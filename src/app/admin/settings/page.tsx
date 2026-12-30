"use client";
import { Ltr } from "@/components/shared/Ltr";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { apiFetcher, api, errorMessage } from "@/lib/api-client";
import { ErrorState } from "@/components/ui/error-state";
import { Switch } from "@/components/ui/switch";
import { useLang } from "@/context/LanguageContext";
import type { LedgerVerify, Settings, Staff } from "@/types/api";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";

/** The two roles the staff screen manages (backend: app/schemas/settings.py StaffRole). */
type StaffRole = "CASHIER" | "SALES";
const STAFF_ROLES: StaffRole[] = ["CASHIER", "SALES"];

type Tab = "store" | "pricing" | "receipt" | "accounting" | "staff" | "security";
type AutoPostPrompt = "enable" | "disable" | "blocked-entries" | "blocked-unknown";

export default function SettingsPage() {
  const { t } = useLang();
  const { data: settings, error: settingsError, isValidating: settingsValidating, mutate } = useSWR<Settings>("/settings", apiFetcher);
  const { data: staff, error: staffError, isValidating: staffValidating, mutate: mutateStaff } = useSWR<Staff[]>("/staff", apiFetcher);
  const [tab, setTab] = useState<Tab>("store");
  // The chain check walks every journal entry, so only ask while the tab is open.
  const { data: ledger } = useSWR<LedgerVerify>(tab === "accounting" ? "/accounting/ledger/verify" : null, apiFetcher);
  const [autoPostPrompt, setAutoPostPrompt] = useState<AutoPostPrompt | null>(null);
  const [autoPostBusy, setAutoPostBusy] = useState(false);
  const [autoPostError, setAutoPostError] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<Settings>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [addStaffError, setAddStaffError] = useState<string | null>(null);
  const [newStaff, setNewStaff] = useState<{ name: string; email: string; password: string; role: StaffRole }>({ name: "", email: "", password: "", role: "CASHIER" });
  const [roleError, setRoleError] = useState<string | null>(null);
  // The staff "are you sure?" popup: creating an account, or moving someone.
  const [staffConfirm, setStaffConfirm] = useState<
    { kind: "add" } | { kind: "role"; id: string; name: string; role: StaffRole } | null
  >(null);
  const [staffBusy, setStaffBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [pwForm, setPwForm] = useState({ current_password: "", new_password: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => { if (settings) setForm(settings); }, [settings]);

  // Auto-post is switched through its own confirmed PATCH below, never as a
  // side effect of saving another tab — the form copy is stripped of it.
  const autoPostFlag = settings?.accounting_auto_post_enabled;
  const autoPostExposed = typeof autoPostFlag === "boolean";
  const ledgerHasEntries = ledger ? ledger.status !== "empty" || ledger.head_row_count > 0 : null;

  function requestAutoPostToggle() {
    if (!autoPostExposed) return;
    setAutoPostError(null);
    if (!autoPostFlag) {
      setAutoPostPrompt("enable");
    } else if (ledgerHasEntries === null) {
      setAutoPostPrompt("blocked-unknown"); // can't prove the books are empty: fail safe
    } else if (ledgerHasEntries) {
      setAutoPostPrompt("blocked-entries");
    } else {
      setAutoPostPrompt("disable");
    }
  }

  async function applyAutoPost(next: boolean) {
    setAutoPostBusy(true);
    setAutoPostError(null);
    try {
      await api.patch("/settings", { accounting_auto_post_enabled: next });
      await mutate(); // the switch renders the server's answer, never the click
      setAutoPostPrompt(null);
    } catch (e) {
      setAutoPostError(errorMessage(e, t.settings.autoPostFailed));
    } finally {
      setAutoPostBusy(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const { accounting_auto_post_enabled: _autoPost, ...payload } = form;
      await api.patch("/settings", payload);
      mutate();
    } catch (e) {
      // The form keeps what was typed; the user fixes it and saves again.
      setSaveError(errorMessage(e, t.settings.saveFailed));
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStaff() {
    setAddStaffError(null);
    setStaffBusy(true);
    try {
      await api.post("/staff", newStaff);
      mutateStaff();
      setNewStaff({ name: "", email: "", password: "", role: "CASHIER" });
      setShowAdd(false);
    } catch (e) {
      // The form stays open with what was typed (an email already in use is one edit away).
      setAddStaffError(errorMessage(e, t.settings.addCashierFailed));
    } finally {
      setStaffBusy(false);
      setStaffConfirm(null);
    }
  }

  // Moving someone between the till and the showroom signs them out (the
  // backend bumps their session version); they come back with the new screens.
  async function handleChangeRole(id: string, role: StaffRole) {
    setRoleError(null);
    setStaffBusy(true);
    try {
      await api.patch(`/staff/${id}`, { role });
      mutateStaff();
    } catch (e) {
      setRoleError(errorMessage(e, t.settings.changeRoleFailed));
    } finally {
      setStaffBusy(false);
      setStaffConfirm(null);
    }
  }

  function closeAddStaff() {
    setShowAdd(false);
    setAddStaffError(null); // an old refusal must not greet the next time the form opens
  }

  async function handleChangePassword() {
    setPwError("");
    if (pwForm.new_password !== pwForm.confirm) {
      setPwError(t.settings.passwordsMismatch);
      return;
    }
    setPwSaving(true);
    try {
      // The answer is ignored on purpose. The old backend sends 204; the new one
      // sends 200 with a fresh token in the body and — what matters — a fresh
      // HttpOnly cookie, which the browser has already stored. Like the login
      // token, the one in the body is never kept where a script can read it.
      await api.post("/auth/change-password", {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwSuccess(true);
      setPwForm({ current_password: "", new_password: "", confirm: "" });
      setTimeout(() => setPwSuccess(false), 3000);
    } catch (e) {
      setPwError(errorMessage(e, t.settings.changePasswordFailed));
    } finally {
      setPwSaving(false);
    }
  }

  const tabs = [
    { id: "store" as const, label: t.settings.tabStore },
    { id: "pricing" as const, label: t.settings.tabPricing },
    { id: "receipt" as const, label: t.settings.tabReceipt },
    { id: "accounting" as const, label: t.settings.accountingTab },
    { id: "staff" as const, label: t.settings.tabStaff },
    { id: "security" as const, label: t.settings.tabSecurity },
  ];

  if (settingsError && !settings) {
    return <ErrorState error={settingsError} onRetry={() => mutate()} retrying={settingsValidating} />;
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-800">{t.nav.settings}</h2>
        {tab !== "staff" && tab !== "security" && tab !== "accounting" && (
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-gold hover:bg-gold-dark text-white text-sm rounded disabled:opacity-60 transition-colors">
            {saving ? t.settings.saving : t.settings.saveChanges}
          </button>
        )}
      </div>

      {saveError && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded p-3">{saveError}</div>}

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
        {tabs.map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id)} className={`flex-1 py-2 rounded text-xs font-medium transition-colors ${tab === tb.id ? "bg-white shadow text-gray-800" : "text-gray-500 hover:text-gray-700"}`}>
            {tb.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-6 space-y-5">
        {tab === "store" && (
          <>
            {/* Inputs sit inside their labels (NEX-64): a click on the text
                focuses the field and a screen reader announces it by name. */}
            <label className="block">
              <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.storeName}</span>
              <input value={(form as any).store_name ?? ""} onChange={(e) => setForm({ ...form, store_name: e.target.value })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
            </label>
            <div>
              <label className="block">
                <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.storeNameAr}</span>
                <input dir="rtl" value={(form as any).store_name_ar ?? ""} onChange={(e) => setForm({ ...form, store_name_ar: e.target.value })} placeholder="فواز النمل" className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm text-start focus:outline-none focus:border-gold" />
              </label>
              <p className="text-[11px] text-gray-400 mt-1">{t.settings.storeNameArHint}</p>
            </div>
            {(["address", "phone", "vat_number"] as const).map((f) => (
              <label key={f} className="block">
                <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.fields[f]}</span>
                {/* A phone or VAT number is typed left-to-right in either language. */}
                <input dir={f === "address" ? undefined : "ltr"} value={(form as any)[f] ?? ""} onChange={(e) => setForm({ ...form, [f]: e.target.value })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
              </label>
            ))}
          </>
        )}

        {tab === "pricing" && (
          <>
            <div className="bg-yellow-50 border border-yellow-200 rounded p-3 text-xs text-yellow-800">
              {t.settings.pricingNotice}
            </div>
            {(["default_margin_pct", "default_making_charge", "vat_percent", "lbp_exchange_rate", "max_discount_percent"] as const).map((f) => (
              <div key={f}>
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.fields[f]}</span>
                  <input type="number" step="0.01" value={(form as any)[f] ?? ""} onChange={(e) => setForm({ ...form, [f]: e.target.value })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
                </label>
                {f === "max_discount_percent" && (
                  <p className="text-[11px] text-gray-400 mt-1">{t.settings.maxDiscountHint}</p>
                )}
              </div>
            ))}

            <div className="border-t border-gray-100 pt-4 space-y-3">
              <div className="text-xs font-medium text-gray-600 uppercase tracking-widest">{t.settings.buybackPricing}</div>
              <p className="text-xs text-gray-400">{t.settings.buybackPricingHelp}</p>
              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.marginMode}</span>
                  <select
                    value={form.default_buyback_margin_mode ?? "USD_PER_GRAM"}
                    onChange={(e) => setForm({ ...form, default_buyback_margin_mode: e.target.value as "USD_PER_GRAM" | "PERCENT" })}
                    className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold bg-white"
                  >
                    <option value="USD_PER_GRAM">{t.settings.marginModes.USD_PER_GRAM}</option>
                    <option value="PERCENT">{t.settings.marginModes.PERCENT}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.marginValue}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={(form.default_buyback_margin_value as any) ?? ""}
                    onChange={(e) => setForm({ ...form, default_buyback_margin_value: e.target.value })}
                    className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.maxDriftPct}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={(form.buyback_rate_drift_pct_max as any) ?? ""}
                    onChange={(e) => setForm({ ...form, buyback_rate_drift_pct_max: e.target.value })}
                    className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
                  />
                </label>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4 space-y-3">
              <div className="text-xs font-medium text-gray-600 uppercase tracking-widest">{t.settings.markupTitle}</div>
              <p className="text-xs text-gray-400">{t.settings.markupHelp}</p>
              <div className="grid grid-cols-3 gap-3">
                {(["markup_k18", "markup_k21", "markup_k24"] as const).map((f) => (
                  <label key={f} className="block">
                    <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
                      {t.settings.markupLabel(f === "markup_k18" ? "18K" : f === "markup_k21" ? "21K" : "24K")}
                    </span>
                    <span className="relative block">
                      <span aria-hidden className="absolute start-3 inset-y-0 flex items-center text-gray-400 text-sm">$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={(form as any)[f] ?? "0"}
                        onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                        className="w-full border border-gray-200 rounded ps-6 pe-3 py-2.5 text-sm focus:outline-none focus:border-gold"
                      />
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4 space-y-3">
              <div className="text-xs font-medium text-gray-600 uppercase tracking-widest">{t.nav.zakat}</div>
              <p className="text-xs text-gray-400">
                {t.settings.nisabHelp}
              </p>
              <label className="block max-w-xs">
                <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.nisabGrams}</span>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={(form.nisab_grams as any) ?? ""}
                  onChange={(e) => setForm({ ...form, nisab_grams: e.target.value })}
                  className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
                />
              </label>
            </div>
          </>
        )}

        {tab === "receipt" && (
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.settings.footerMessage}</span>
            <textarea rows={3} value={form.receipt_footer ?? ""} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold resize-none" />
          </label>
        )}

        {tab === "security" && (
          <div className="space-y-4">
            <div className="text-sm font-medium text-gray-800">{t.settings.changePassword}</div>
            {pwSuccess && <div role="status" className="bg-green-50 border border-green-200 text-green-800 text-sm rounded p-3">{t.settings.passwordChanged}</div>}
            {pwError && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded p-3">{pwError}</div>}
            {(["current_password", "new_password", "confirm"] as const).map((f) => (
              <label key={f} className="block">
                <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
                  {f === "current_password" ? t.settings.currentPassword : f === "new_password" ? t.settings.newPassword : t.settings.confirmNewPassword}
                </span>
                <input
                  type="password"
                  value={pwForm[f]}
                  onChange={(e) => setPwForm({ ...pwForm, [f]: e.target.value })}
                  className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
                  placeholder="••••••••"
                />
              </label>
            ))}
            <button
              onClick={handleChangePassword}
              disabled={pwSaving || !pwForm.current_password || !pwForm.new_password || !pwForm.confirm}
              className="px-5 py-2.5 bg-gold hover:bg-gold-dark text-white text-sm rounded disabled:opacity-60 transition-colors"
            >
              {pwSaving ? t.settings.saving : t.settings.updatePassword}
            </button>
          </div>
        )}

        {tab === "accounting" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-gray-800">{t.settings.autoPostTitle}</div>
                <p className="text-xs text-gray-500 mt-1">{t.settings.autoPostHelp}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-xs font-medium ${autoPostFlag ? "text-green-700" : "text-gray-500"}`}>
                  {autoPostExposed ? (autoPostFlag ? t.settings.autoPostOn : t.settings.autoPostOff) : "—"}
                </span>
                <Switch
                  label={t.settings.autoPostTitle}
                  checked={autoPostFlag === true}
                  disabled={!autoPostExposed || autoPostBusy}
                  onClick={requestAutoPostToggle}
                />
              </div>
            </div>

            {!autoPostExposed && (
              <div className="bg-gray-50 border border-gray-200 rounded p-3 text-xs text-gray-600">{t.settings.autoPostUnavailable}</div>
            )}

            {autoPostPrompt && (
              <div
                role="alertdialog"
                aria-labelledby="autopost-prompt-title"
                className={`rounded p-4 space-y-3 border ${autoPostPrompt === "enable" ? "bg-yellow-50 border-yellow-200" : "bg-red-50 border-red-200"}`}
              >
                <div id="autopost-prompt-title" className="text-sm font-semibold text-gray-800">
                  {autoPostPrompt === "enable" ? t.settings.autoPostEnableTitle : t.settings.autoPostDisableTitle}
                </div>
                <p className="text-xs text-gray-700">
                  {autoPostPrompt === "enable" && t.settings.autoPostEnableWarning}
                  {autoPostPrompt === "disable" && t.settings.autoPostDisableWarning}
                  {autoPostPrompt === "blocked-entries" && t.settings.autoPostDisableBlocked}
                  {autoPostPrompt === "blocked-unknown" && t.settings.autoPostStateUnknownBlocked}
                </p>
                {autoPostError && <p className="text-xs text-red-600">{autoPostError}</p>}
                <div className="flex gap-2">
                  {autoPostPrompt === "enable" && (
                    <button onClick={() => applyAutoPost(true)} disabled={autoPostBusy} className="px-4 py-2 bg-gold hover:bg-gold-dark text-white text-xs rounded disabled:opacity-60">
                      {autoPostBusy ? t.settings.saving : t.settings.autoPostEnableConfirm}
                    </button>
                  )}
                  {autoPostPrompt === "disable" && (
                    <button onClick={() => applyAutoPost(false)} disabled={autoPostBusy} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs rounded disabled:opacity-60">
                      {autoPostBusy ? t.settings.saving : t.settings.autoPostDisableConfirm}
                    </button>
                  )}
                  <button onClick={() => setAutoPostPrompt(null)} disabled={autoPostBusy} className="px-4 py-2 border border-gray-200 rounded text-xs text-gray-700 hover:bg-gray-50">
                    {autoPostPrompt.startsWith("blocked") ? t.settings.close : t.settings.cancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "staff" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{t.settings.cashiers}</span>
              <button onClick={() => setShowAdd(true)} className="px-3 py-1.5 bg-gold text-white text-xs rounded hover:bg-gold-dark">{t.settings.addCashier}</button>
            </div>
            {showAdd && (
              <div className="bg-gray-50 rounded-lg p-4 space-y-3 border border-gray-200">
                {(["name", "email", "password"] as const).map((f) => (
                  <input key={f} dir={f === "name" ? undefined : "ltr"} placeholder={t.settings.staffFields[f]} aria-label={t.settings.staffFields[f]} type={f === "password" ? "password" : f === "email" ? "email" : "text"} value={newStaff[f]} onChange={(e) => setNewStaff({ ...newStaff, [f]: e.target.value })} className="w-full border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-gold" />
                ))}
                <label className="block">
                  <span className="text-xs text-gray-500 mb-1 block">{t.settings.staffRole}</span>
                  <select
                    value={newStaff.role}
                    onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value as StaffRole })}
                    className="w-full border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-gold bg-white"
                  >
                    {STAFF_ROLES.map((r) => <option key={r} value={r}>{t.settings.staffRoles[r]}</option>)}
                  </select>
                </label>
                {addStaffError && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs rounded p-2">{addStaffError}</div>}
                <div className="flex gap-2">
                  <button onClick={() => setStaffConfirm({ kind: "add" })} className="px-4 py-2 bg-gold text-white text-xs rounded">{t.common.save}</button>
                  <button onClick={closeAddStaff} className="px-4 py-2 border rounded text-xs">{t.settings.cancel}</button>
                </div>
              </div>
            )}
            <ConfirmDialog
              open={staffConfirm !== null}
              title={staffConfirm?.kind === "role" ? t.confirm.roleTitle : t.confirm.addStaffTitle}
              message={
                staffConfirm?.kind === "role"
                  ? t.confirm.roleMessage(staffConfirm.name, t.settings.staffRoles[staffConfirm.role])
                  : t.confirm.addStaffMessage(newStaff.name || newStaff.email, t.settings.staffRoles[newStaff.role])
              }
              confirmLabel={staffConfirm?.kind === "role" ? t.confirm.roleConfirm : t.confirm.addStaffConfirm}
              cancelLabel={t.confirm.keep}
              busy={staffBusy}
              onConfirm={() => {
                if (staffConfirm?.kind === "role") handleChangeRole(staffConfirm.id, staffConfirm.role);
                else handleAddStaff();
              }}
              onCancel={() => setStaffConfirm(null)}
            />
            {roleError && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs rounded p-2">{roleError}</div>}
            <div className="divide-y divide-gray-100">
              {staffError && !staff && (
                <ErrorState error={staffError} onRetry={() => mutateStaff()} retrying={staffValidating} />
              )}
              {staff?.map((s) => (
                <div key={s.id} className="flex items-center py-3">
                  <div className="flex-1">
                    <div className="text-sm font-medium">{s.name}</div>
                    <div className="text-xs text-gray-400"><Ltr>{s.email}</Ltr></div>
                  </div>
                  {(s.role === "CASHIER" || s.role === "SALES") && (
                    <select
                      value={s.role}
                      onChange={(e) => setStaffConfirm({ kind: "role", id: s.id, name: s.name, role: e.target.value as StaffRole })}
                      aria-label={`${t.settings.staffRole}: ${s.name}`}
                      className="me-3 border border-gray-200 rounded px-2 py-1 text-xs bg-white focus:outline-none focus:border-gold"
                    >
                      {STAFF_ROLES.map((r) => <option key={r} value={r}>{t.settings.staffRoles[r]}</option>)}
                    </select>
                  )}
                  <span className={`text-xs px-2 py-0.5 rounded-full ${s.is_active ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"}`}>{s.is_active ? t.settings.staffActive : t.settings.staffDisabled}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

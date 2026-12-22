"use client";

import { Fragment, useEffect, useState } from "react";
import { accounting, periodClose, Period, ReadinessT, YearPreviewT } from "@/lib/accounting";
import { useLang } from "@/context/LanguageContext";
import { PageHeader } from "@/components/accounting/PageHeader";
import { SectionCard } from "@/components/accounting/SectionCard";
import { ActionBar } from "@/components/accounting/ActionBar";
import { DataTable } from "@/components/accounting/DataTable";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api-client";
import { getStoredUser } from "@/lib/auth";
import { Ltr } from "@/components/shared/Ltr";
import type { Translations } from "@/i18n/en";

const SELECT = "border border-gray-200 rounded px-3 py-2.5 text-sm bg-white focus:border-gold focus:outline-none";

type ReadinessTexts = Translations["accounting"]["periods"]["readiness"];

// The server's detail is English; the text comes from the key. Period labels and years after the
// first ": " read the same in either language, so they are kept. Unknown keys show the detail.
function readinessText(key: string, ok: boolean, n: number, detail: string, r: ReadinessTexts): string {
  const tail = detail.includes(": ") ? detail.slice(detail.indexOf(": ")) : "";
  switch (key) {
    case "prior_periods_closed": return ok ? r.priorOk : r.priorOpen + tail;
    case "chain_intact": return ok ? r.chainOk : r.chainBroken;
    case "unreconciled_bank_lines": return r.unreconciled(n);
    case "open_vendor_bills": return r.openBills(n);
    case "unclosed_earlier_years": return r.unclosedYears(n) + tail;
    default: return detail;
  }
}

export default function PeriodsPage() {
  const { t } = useLang();
  const a = t.accounting.periods;
  const c = t.accounting.common;
  const x = t.accounting.extra;

  const [periods, setPeriods] = useState<Period[]>([]);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(6);
  const [error, setError] = useState<string | null>(null);
  // Open, close, reopen and close-year are admin-only routes; check and preview are open to accountants.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { setIsAdmin(getStoredUser()?.role === "ADMIN"); }, []);

  // Per-period close readiness (keyed by period id)
  const [checking, setChecking] = useState<Record<string, ReadinessT>>({});

  // Year-end close
  const [yr, setYr] = useState(2026);
  const [preview, setPreview] = useState<YearPreviewT | null>(null);
  const [yearMsg, setYearMsg] = useState<string | null>(null);

  async function load() {
    try { setPeriods((await accounting.listPeriods()).items); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function open() {
    setError(null);
    try { await accounting.openPeriod(year, month); await load(); }
    catch (e) { setError(errorMessage(e, t.errors.actionFailed)); }
  }

  async function check(p: Period) {
    setError(null);
    try {
      const r = await periodClose.readiness(p.year, p.period_no);
      setChecking((c) => ({ ...c, [p.id]: r }));
    } catch (e) { setError(errorMessage(e, t.errors.loadFailed)); }
  }
  async function close(p: Period) {
    setError(null);
    try {
      await accounting.closePeriod(p.id);
      setChecking({}); // closing one month changes the next month's readiness
      await load();
    } catch (e) { setError(errorMessage(e, t.errors.actionFailed)); }
  }
  async function reopen(p: Period) {
    setError(null);
    try { await accounting.reopenPeriod(p.id); setChecking({}); await load(); }
    catch (e) { setError(errorMessage(e, t.errors.actionFailed)); }
  }

  async function previewYear() {
    setYearMsg(null);
    try { setPreview(await periodClose.yearPreview(yr)); } catch (e) { setYearMsg(errorMessage(e, t.errors.loadFailed)); }
  }
  async function doCloseYear() {
    setYearMsg(null);
    try {
      const r = await periodClose.closeYear(yr);
      setYearMsg(x.yearClosed(yr, r.entry_no, r.opened_periods.length, yr + 1));
      setPreview(null);
      await load();
    } catch (e) { setYearMsg(errorMessage(e, t.errors.actionFailed)); }
  }

  return (
    <div className="p-6 space-y-6">
      <PageHeader eyebrow={a.eyebrow} title={a.title} description={a.description} />
      {error && <div className="text-sm text-red-600">{error}</div>}

      <ActionBar>
        <Input
          type="number"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          aria-label={a.year}
          className="w-28"
        />
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label={a.month} className={SELECT}>
          {x.months.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
        </select>
        {isAdmin && <Button onClick={open}>{a.openPeriod}</Button>}
      </ActionBar>

      <SectionCard title={a.title} flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: 540 }}>
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-gray-400 text-start">{a.colYear}</th>
                <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-gray-400 text-start">{a.colMonth}</th>
                <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-gray-400 text-start">{a.colStatus}</th>
                <th className="px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-gray-400 text-end"><span className="sr-only">{t.common.actions}</span></th>
              </tr>
            </thead>
            <tbody>
              {loading ? <TableSkeleton cols={4} /> : periods.map((p) => {
                const r = checking[p.id];
                return (
                  <Fragment key={p.id}>
                    <tr className="border-b border-gray-50 hover:bg-gray-50/50">
                      <td className="px-4 py-3 text-gray-700 text-start">{p.year}</td>
                      <td className="px-4 py-3 text-gray-700 text-start">{x.months[p.period_no - 1]}</td>
                      <td className="px-4 py-3 text-gray-700 text-start">{x.periodStatus[p.status as keyof typeof x.periodStatus] ?? p.status}</td>
                      <td className="px-4 py-3 text-end">
                        {p.status === "OPEN"
                          ? <Button variant="ghost" size="sm" onClick={() => check(p)}>{a.checkClose}</Button>
                          : isAdmin && <Button variant="ghost" size="sm" onClick={() => reopen(p)}>{a.reopen}</Button>}
                      </td>
                    </tr>
                    {r && p.status === "OPEN" && (
                      <tr className="border-b border-gray-50 bg-gray-50/50">
                        <td colSpan={4} className="px-4 py-3">
                          <div className="space-y-1">
                            {r.hard.map((h) => (
                              <div key={h.key} className={h.ok ? "text-green-700" : "text-red-700"}>
                                {h.ok ? "✓" : "✗"} {readinessText(h.key, h.ok, 0, h.detail, a.readiness)}
                              </div>
                            ))}
                            {r.soft.map((s) => (
                              <div key={s.key} className={s.count > 0 ? "text-amber-700" : "text-gray-400"}>
                                {s.count > 0 ? "⚠" : "·"} {readinessText(s.key, true, s.count, s.detail, a.readiness)}
                              </div>
                            ))}
                            {isAdmin && (
                              <Button onClick={() => close(p)} disabled={!r.can_close} size="sm" className="mt-1">
                                {r.can_close ? a.closePeriod : a.blocked}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
              }
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title={a.yearEndClose}>
        <div className="flex flex-wrap gap-2 items-center">
          <Input
            type="number"
            value={yr}
            onChange={(e) => setYr(Number(e.target.value))}
            aria-label={a.year}
            className="w-28"
          />
          <Button variant="outline" onClick={previewYear}>{a.preview}</Button>
        </div>
        {preview && (
          <div className="mt-4 space-y-3">
            <div className="text-sm">
              {a.netIncome}: <b><Ltr>{preview.net_income}</Ltr></b>
              {preview.already_closed && <span className="text-amber-700"> · {a.alreadyClosed}</span>}
            </div>
            <DataTable
              columns={[
                { key: "name", label: a.colAccount },
                { key: "debit", label: a.colDebit, align: "end", render: (l) => l.debit },
                { key: "credit", label: a.colCredit, align: "end", render: (l) => l.credit },
              ]}
              rows={preview.lines}
              rowKey={(l) => l.code + l.name}
              empty={c.noData}
            />
            {isAdmin && (
              <Button onClick={doCloseYear} disabled={preview.already_closed}>
                {a.closeYear} {yr}
              </Button>
            )}
          </div>
        )}
        {yearMsg && <div className="mt-3 text-sm text-green-700">{yearMsg}</div>}
      </SectionCard>
    </div>
  );
}

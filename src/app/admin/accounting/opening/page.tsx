"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { accounting, ar, CustomerT } from "@/lib/accounting";
import { api, apiFetcher } from "@/lib/api-client";
import { KARATS, today } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { ErrorNote, type Failure } from "@/components/accounting/ErrorNote";
import { PageHeader } from "@/components/accounting/PageHeader";
import { SectionCard } from "@/components/accounting/SectionCard";
import { DataTable } from "@/components/accounting/DataTable";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Ltr } from "@/components/shared/Ltr";
import type { Settings, Supplier } from "@/types/api";

const SELECT = "border border-gray-200 rounded px-3 py-2.5 text-sm bg-white focus:border-gold focus:outline-none disabled:bg-gray-50 disabled:text-gray-400";
const CASH_KEYS = [["CASH", "cashUsd"], ["BANK", "bank"], ["CASH_PETTY", "pettyCash"]] as const;

/** "" → null (not typed); a typed number → padded to `places`; anything else (a sign, too many decimals) → false. */
function fix(raw: string, places: number): string | null | false {
  const v = raw.trim();
  if (v === "") return null;
  if (!new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(v)) return false;
  const [i, f = ""] = v.split(".");
  return `${i}.${f.padEnd(places, "0")}`;
}
const isZero = (v: string) => Number(v) === 0;
/** The typed value when it is a non-zero amount; null when empty or zero. */
const amountOf = (raw: string, places: number) => { const v = fix(raw, places); return v && !isZero(v) ? v : null; };
const invalid = (raw: string, places: number) => fix(raw, places) === false;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 max-w-56">
      <label className="flex flex-col gap-1 text-xs text-gray-500">{label}{children}</label>
      {hint && <span className="text-[11px] text-gray-400">{hint}</span>}
    </div>
  );
}

const PAGE_SIZE = 100;
/** Every item of a paged list, by name. */
async function allByName<T extends { name: string }>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const { items, total } = await apiFetcher<{ items: T[]; total: number }>(`${path}page_size=${PAGE_SIZE}&page=${page}`);
    all.push(...items);
    // !(<), not >=: a backend that does not page yet sends no total, and must not be asked for ever
    if (items.length < PAGE_SIZE || !(all.length < total)) return all.sort((a, b) => a.name.localeCompare(b.name));
  }
}

type SupplierDebt = { key: number; supplier: Supplier; cash: string | null; grams: Record<string, string> };

export default function OpeningBalances() {
  const { t } = useLang();
  const o = t.accounting.opening;
  const c = t.accounting.common;

  const [failure, setFailure] = useState<Failure | null>(null);
  const [autoPost, setAutoPost] = useState<boolean | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<CustomerT[]>([]);
  useEffect(() => {
    apiFetcher<Settings>("/settings").then((s) => setAutoPost(s.accounting_auto_post_enabled === true)).catch((e) => setFailure({ err: e, during: "load" }));
    allByName<Supplier>("/suppliers?is_active=true&").then(setSuppliers).catch((e) => setFailure({ err: e, during: "load" }));
    // USD only until the accountant answers on LBP customers; an LBP customer's invoice would post the amount as LBP.
    allByName<CustomerT>("/accounting/ar/customers?").then((xs) => setCustomers(xs.filter((x) => x.currency === "USD"))).catch((e) => setFailure({ err: e, during: "load" }));
  }, []);
  // Not known yet counts as locked: nothing may be typed against live auto-posting.
  const locked = autoPost !== false;

  // The opening date: the entry's as_of and the date of each customer-debt invoice.
  const [asOf, setAsOf] = useState(today());

  // One debt request at a time, across both forms: a double click must not post twice.
  const [busy, setBusy] = useState(false);

  // ── Supplier debts ──
  const [supplierId, setSupplierId] = useState("");
  const [cash, setCash] = useState("");
  const [grams, setGrams] = useState<Record<string, string>>({});
  const [debts, setDebts] = useState<SupplierDebt[]>([]);
  const cashDue = amountOf(cash, 2);
  const gramsDue = Object.fromEntries(KARATS.flatMap((k) => { const g = amountOf(grams[k] ?? "", 3); return g ? [[k, g]] : []; }));
  const hasGrams = Object.keys(gramsDue).length > 0;
  const debtBad = invalid(cash, 2) || KARATS.some((k) => invalid(grams[k] ?? "", 3));

  async function recordSupplierDebt() {
    if (busy) return;
    setFailure(null);
    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) return;
    setBusy(true);
    try {
      await api.post(`/suppliers/${supplierId}/purchases`, {
        payment_mode: cashDue && hasGrams ? "MIXED" : hasGrams ? "GOLD" : "CASH",
        items: [], total_cash_due: cashDue ?? "0", total_grams_due_by_karat: gramsDue,
        cash_paid_at_creation: "0", gold_payments_at_creation: [], notes: "Opening debt",
      });
      setDebts((d) => [...d, { key: d.length, supplier, cash: cashDue, grams: gramsDue }]);
      setCash(""); setGrams({});
    } catch (e) { setFailure({ err: e, during: "action" }); }
    finally { setBusy(false); }
  }

  // ── Customer debts ──
  const [customerId, setCustomerId] = useState("");
  const [owed, setOwed] = useState("");
  const [invoices, setInvoices] = useState<{ invoice_no: string; customer: string; total: string }[]>([]);
  const owedAmount = amountOf(owed, 2);

  async function recordCustomerDebt() {
    if (busy) return;
    setFailure(null);
    const customer = customers.find((x) => x.id === customerId);
    if (!customer || !owedAmount) return;
    setBusy(true);
    try {
      const inv = await ar.createInvoice({
        customer_id: customerId, invoice_date: asOf, vat_percent: "0", memo: "Opening balance",
        lines: [{ description: "Opening balance", quantity: 1, unit_price: owedAmount }],
      });
      setInvoices((l) => [...l, { invoice_no: inv.invoice_no, customer: customer.name, total: inv.total }]);
      setOwed("");
    } catch (e) { setFailure({ err: e, during: "action" }); }
    finally { setBusy(false); }
  }

  // ── Opening entry ──
  const [lines, setLines] = useState<Record<string, string>>({});
  const [rate, setRate] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [posting, setPosting] = useState(false);
  const [entryNo, setEntryNo] = useState<string | null>(null);
  const entryKeys = [...CASH_KEYS.map(([k]) => k), "AR"];
  const entryBad = entryKeys.some((k) => invalid(lines[k] ?? "", 2)) || invalid(rate, 2);

  async function postOpening() {
    setFailure(null); setPosting(true);
    const cash_lines = entryKeys.flatMap((k) => { const a = amountOf(lines[k] ?? "", 2); return a ? [{ system_key: k, amount: a }] : []; });
    const gold = amountOf(rate, 2);
    try {
      const e = await accounting.opening({ as_of: asOf, cash_lines, ...(gold ? { gold_rate_24k: gold } : {}) });
      setEntryNo(e.entry_no);
    } catch (e) { setFailure({ err: e, during: "action" }); }
    finally { setPosting(false); setConfirming(false); }
  }

  const setLine = (k: string, v: string) => setLines((l) => ({ ...l, [k]: v }));
  const num = "w-36 text-end tabular-nums";

  return (
    <div className="p-6 space-y-6">
      <PageHeader eyebrow={o.eyebrow} title={o.title} description={o.description} />
      <ErrorNote failure={failure} />
      {autoPost === true && (
        <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{o.autoPostOn}</div>
      )}

      <SectionCard title={o.supplierTitle}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={c.supplier}>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} disabled={locked} className={SELECT}>
              <option value="">{c.supplier}…</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label={o.cashOwed}>
            <Input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} disabled={locked} className={num} />
          </Field>
          {KARATS.map((k) => (
            <Field key={k} label={o.gramsOwed(k)}>
              <Input inputMode="decimal" value={grams[k] ?? ""} onChange={(e) => setGrams((g) => ({ ...g, [k]: e.target.value }))} disabled={locked} className={num} />
            </Field>
          ))}
          <Button onClick={recordSupplierDebt} disabled={locked || busy || !supplierId || debtBad || (!cashDue && !hasGrams)}>{o.recordDebt}</Button>
        </div>
        {debts.length > 0 && (
          <div className="mt-5 -mx-5 -mb-5 border-t border-gray-100">
            <DataTable
              columns={[
                { key: "supplier", label: o.colSupplier, render: (r: SupplierDebt) => r.supplier.name },
                { key: "cash", label: o.colCash, align: "end", render: (r: SupplierDebt) => <Ltr className="tabular-nums">{r.cash ?? "—"}</Ltr> },
                { key: "grams", label: o.colGrams, align: "end", render: (r: SupplierDebt) => (
                  <Ltr className="tabular-nums">{Object.entries(r.grams).map(([k, g]) => `${k} ${g}`).join(" · ") || "—"}</Ltr>
                ) },
                { key: "link", label: "", align: "end", render: (r: SupplierDebt) => (
                  <Link href={`/admin/suppliers/${r.supplier.id}`} className="text-gold hover:underline text-xs">{o.viewSupplier}</Link>
                ) },
              ]}
              rows={debts}
              rowKey={(r) => String(r.key)}
              empty={c.noData}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard title={o.customerTitle}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={o.customer}>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} disabled={locked} className={SELECT}>
              <option value="">{o.customer}…</option>
              {customers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label={o.amountOwed}>
            <Input inputMode="decimal" value={owed} onChange={(e) => setOwed(e.target.value)} disabled={locked} className={num} />
          </Field>
          <Button onClick={recordCustomerDebt} disabled={locked || busy || !customerId || !owedAmount || invalid(owed, 2)}>{o.recordDebt}</Button>
        </div>
        {invoices.length > 0 && (
          <div className="mt-5 -mx-5 -mb-5 border-t border-gray-100">
            <DataTable
              columns={[
                { key: "customer", label: o.colCustomer, render: (r: (typeof invoices)[number]) => r.customer },
                { key: "invoice_no", label: o.colInvoiceNo, render: (r: (typeof invoices)[number]) => <Ltr>{r.invoice_no}</Ltr> },
                { key: "total", label: c.total, align: "end", render: (r: (typeof invoices)[number]) => <Ltr className="tabular-nums">{r.total}</Ltr> },
              ]}
              rows={invoices}
              rowKey={(r) => r.invoice_no}
              empty={c.noData}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard title={o.entryTitle}>
        <div className="flex flex-wrap items-start gap-3">
          <Field label={o.date}>
            <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} disabled={locked} className="w-40" />
          </Field>
          {CASH_KEYS.map(([k, name]) => (
            <Field key={k} label={o[name]}>
              <Input inputMode="decimal" value={lines[k] ?? ""} onChange={(e) => setLine(k, e.target.value)} disabled={locked} className={num} />
            </Field>
          ))}
          <Field label={o.customersOwe} hint={o.customersOweHint}>
            <Input inputMode="decimal" value={lines.AR ?? ""} onChange={(e) => setLine("AR", e.target.value)} disabled={locked} className={num} />
          </Field>
          <Field label={o.goldRate}>
            <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} disabled={locked} className={num} />
          </Field>
        </div>
        <p className="mt-4 text-xs text-gray-500">{o.lbpNote}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => setConfirming(true)} disabled={locked || entryBad || !!entryNo}>{o.postBtn}</Button>
          {entryNo && (
            <span role="status" className="text-sm text-green-700">
              {o.posted(entryNo)}{" "}
              <Link href="/admin/accounting/journal" className="text-gold hover:underline">{o.openJournal}</Link>
            </span>
          )}
        </div>
      </SectionCard>

      <Dialog open={confirming} onClose={() => !posting && setConfirming(false)} title={o.confirmTitle}>
        <p className="text-sm text-gray-600">{o.confirmBody}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirming(false)} disabled={posting}>{c.cancel}</Button>
          <Button onClick={postOpening} disabled={posting}>{c.post}</Button>
        </div>
      </Dialog>
    </div>
  );
}

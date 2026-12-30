"use client";

import { useEffect, useState } from "react";
import { ar, CustomerT } from "@/lib/accounting";
import { apiFetcher, downloadFile } from "@/lib/api-client";
import { ErrorNote, type Failure } from "@/components/accounting/ErrorNote";
import { firstOfYear, formatLBP, formatUSD, today } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { PageHeader } from "@/components/accounting/PageHeader";
import { SectionCard } from "@/components/accounting/SectionCard";
import { ActionBar } from "@/components/accounting/ActionBar";
import { DataTable } from "@/components/accounting/DataTable";
import { CardSkeleton } from "@/components/ui/skeleton";
import { Money } from "@/components/accounting/Money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Ltr } from "@/components/shared/Ltr";

const SELECT = "border border-gray-200 rounded px-3 py-2.5 text-sm bg-white focus:border-gold focus:outline-none";

type InvoiceT = Awaited<ReturnType<typeof ar.listInvoices>>["items"][number];

// An invoice is in its own currency; the amounts are not USD for an LBP one.
const invoiceMoney = (i: InvoiceT, v: string) => (i.currency === "LBP" ? formatLBP(v) : formatUSD(v));

export default function Receivables() {
  const { t, lang } = useLang();
  const a = t.accounting.receivables;
  const c = t.accounting.common;

  // AR statement PDF spans the current year to date.
  const stmtUntil = today();
  const stmtFrom = firstOfYear();
  async function statementPdf(cust: CustomerT) {
    setFailure(null);
    try {
      await downloadFile(
        `/accounting/ar/customers/${cust.id}/statement?from=${stmtFrom}&until=${stmtUntil}&format=pdf&lang=${lang}`,
        `statement-${cust.name}-${stmtUntil}.pdf`);
    } catch (e) { setFailure({ err: e, during: "action" }); }
  }

  // The customer whose invoices are open (one at a time) and their list.
  const [openCust, setOpenCust] = useState<CustomerT | null>(null);
  const [invoices, setInvoices] = useState<InvoiceT[]>([]);
  async function toggleInvoices(cust: CustomerT) {
    setFailure(null);
    if (openCust?.id === cust.id) { setOpenCust(null); return; }
    try {
      setInvoices((await ar.listInvoices(cust.id)).items);
      setOpenCust(cust);
    } catch (e) { setFailure({ err: e, during: "load" }); }
  }
  async function invoicePdf(inv: InvoiceT) {
    setFailure(null);
    try { await downloadFile(`/accounting/ar/invoices/${inv.id}/pdf?lang=${lang}`, `invoice-${inv.invoice_no}.pdf`); }
    catch (e) { setFailure({ err: e, during: "action" }); }
  }

  const [customers, setCustomers] = useState<CustomerT[]>([]);
  // The server returns the first 200; the search narrows it there, not here.
  const [search, setSearch] = useState("");
  const [custTick, setCustTick] = useState(0); // bumped by load() to refetch the list with the current search
  // One save at a time: a double click must not post a receipt twice.
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [tie, setTie] = useState<{ matches: boolean; gl_ar_balance: string; subledger_balance: string } | null>(null);
  const [aging, setAging] = useState<{ totals: Record<string, string>; grand_total: string } | null>(null);
  const [rcCust, setRcCust] = useState("");
  const [rcAmt, setRcAmt] = useState("");
  // Receipt currency is the "recorded-in" currency — it must match the invoices
  // being settled. fx_rate (LBP per USD) is the settlement-day rate; realized FX
  // is booked when it differs from the invoice's captured rate.
  const [rcCcy, setRcCcy] = useState("USD");
  // Which till the money went into. It follows the receipt's currency (the server refuses a CASH receipt in LBP),
  // but the cashier may pick Bank.
  const [rcInto, setRcInto] = useState("CASH");
  const [rcRate, setRcRate] = useState("1");
  const [lbpRate, setLbpRate] = useState("1");
  // The last receipt as the server answered; worded when it is shown.
  const [recorded, setRecorded] = useState<{ receipt_no: string; unapplied_amount: string } | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      setCustTick((n) => n + 1);
      setTie(await ar.verify());
      setAging(await ar.aging(today()));
    } catch (e) { setFailure({ err: e, during: "load" }); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    // `live` drops a slow reply for an older search, so it cannot overwrite the newer list
    let live = true;
    const id = setTimeout(() => ar.listCustomers(search)
      .then((r) => { if (live) setCustomers(r.items); })
      .catch((e) => { if (live) setFailure({ err: e, during: "load" }); }), search ? 300 : 0);
    return () => { live = false; clearTimeout(id); };
  }, [search, custTick]);
  // A receipt must not go to a customer the search has hidden from the picker.
  useEffect(() => {
    if (rcCust && !customers.some((cu) => cu.id === rcCust)) setRcCust("");
  }, [customers, rcCust]);
  useEffect(() => {
    apiFetcher<{ lbp_exchange_rate: number | string | null }>("/settings")
      .then((s) => { if (s.lbp_exchange_rate) setLbpRate(String(s.lbp_exchange_rate)); })
      .catch(() => {});
  }, []);

  function setRcCurrency(currency: string) {
    setRcCcy(currency);
    setRcInto(currency === "USD" ? "CASH" : "CASH_LBP");
    setRcRate(currency === "USD" ? "1" : lbpRate);
  }

  async function create() {
    setFailure(null); setBusy(true);
    try { await ar.createCustomer({ name, credit_limit: limit || undefined }); setName(""); setLimit(""); await load(); }
    catch (e) { setFailure({ err: e, during: "action" }); }
    finally { setBusy(false); }
  }
  async function receipt() {
    setFailure(null); setRecorded(null); setBusy(true);
    try {
      const r = await ar.createReceipt({
        customer_id: rcCust, receipt_date: today(), amount: rcAmt, payment_system_key: rcInto,
        currency: rcCcy, fx_rate: rcCcy === "USD" ? "1" : (rcRate || "1"),
      });
      setRecorded(r); setRcAmt(""); await load();
    } catch (e) { setFailure({ err: e, during: "action" }); }
    finally { setBusy(false); }
  }

  const agingCells = aging ? [
    { label: a.agingCurrent, v: aging.totals["0_30"] },
    { label: a.aging3160, v: aging.totals["31_60"] },
    { label: a.aging6190, v: aging.totals["61_90"] },
    { label: a.aging90, v: aging.totals["90_plus"] },
    { label: c.total, v: aging.grand_total },
  ] : [];

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        eyebrow={a.eyebrow}
        title={a.title}
        description={a.description}
        actions={tie && (
          <span className={`text-xs ${tie.matches ? "text-green-700" : "text-red-700"}`}>
            {tie.matches ? "✓" : "✗"} <Ltr>{tie.gl_ar_balance} / {tie.subledger_balance}</Ltr>
          </span>
        )}
      />
      <ErrorNote failure={failure} />

      {loading && !aging && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      )}

      {aging && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {agingCells.map((cell, i) => (
            <div key={cell.label} className={`rounded-xl border p-4 ${i === 4 ? "border-gold/30 bg-gold/5" : "border-gray-100 bg-white"}`}>
              <div className="text-[10px] uppercase tracking-widest text-gray-400 mb-1">{cell.label}</div>
              <div className="text-lg font-semibold text-gray-800"><Money value={cell.v} dash /></div>
            </div>
          ))}
        </div>
      )}

      <ActionBar hint={a.receiptHint}>
        <select value={rcCust} onChange={(e) => setRcCust(e.target.value)} className={SELECT}>
          <option value="">{c.customer}…</option>
          {customers.map((cu) => <option key={cu.id} value={cu.id}>{cu.name}</option>)}
        </select>
        <select value={rcCcy} onChange={(e) => setRcCurrency(e.target.value)} className={SELECT}>
          <option value="USD">USD</option>
          <option value="LBP">LBP</option>
        </select>
        <select value={rcInto} onChange={(e) => setRcInto(e.target.value)} aria-label={a.paidInto} className={SELECT}>
          <option value="CASH">{a.cashUsd}</option>
          <option value="CASH_LBP">{a.cashLbp}</option>
          <option value="BANK">{a.bank}</option>
        </select>
        <Input placeholder={c.fxRate} value={rcRate} onChange={(e) => setRcRate(e.target.value)}
               disabled={rcCcy === "USD"} className="w-28 text-end disabled:bg-gray-50 disabled:text-gray-400" />
        <Input placeholder={a.amountPlaceholder} value={rcAmt} onChange={(e) => setRcAmt(e.target.value)} className="w-32 text-end" />
        <Button onClick={receipt} disabled={busy || !rcCust || !rcAmt}>{a.recordBtn}</Button>
        {recorded && <span role="status" className="text-sm text-green-700 ms-1">{a.receiptRecorded(recorded.receipt_no, recorded.unapplied_amount)}</span>}
      </ActionBar>

      <SectionCard title={a.title} flush>
        <div className="p-3 border-b border-gray-100">
          <Input type="search" aria-label={t.common.search} placeholder={t.common.search} value={search}
                 onChange={(e) => setSearch(e.target.value)} className="w-64" />
        </div>
        <DataTable
          columns={[
            { key: "name", label: a.colCustomer },
            { key: "currency", label: c.currency },
            { key: "open_balance", label: a.colOpenBalance, align: "end", render: (r: CustomerT) => <Money value={r.open_balance} dash /> },
            { key: "statement", label: c.statement, align: "end", render: (r: CustomerT) => (
              <button onClick={() => statementPdf(r)} className="text-gold hover:underline text-xs">{c.pdf}</button>
            ) },
            { key: "invoices", label: a.invoices, align: "end", render: (r: CustomerT) => (
              <button onClick={() => toggleInvoices(r)} aria-expanded={openCust?.id === r.id} className="text-gold hover:underline text-xs">{a.invoices}</button>
            ) },
          ]}
          rows={customers}
          rowKey={(r) => r.id}
          empty={a.empty}
          loading={loading}
        />
      </SectionCard>

      {openCust && (
        <SectionCard title={`${a.invoices} · ${openCust.name}`} flush>
          <DataTable
            columns={[
              { key: "invoice_no", label: a.colInvoiceNo, render: (i: InvoiceT) => <Ltr>{i.invoice_no}</Ltr> },
              { key: "invoice_date", label: c.date, render: (i: InvoiceT) => <Ltr>{i.invoice_date}</Ltr> },
              { key: "total", label: c.total, align: "end", render: (i: InvoiceT) => <Ltr className="tabular-nums">{invoiceMoney(i, i.total)}</Ltr> },
              { key: "amount_paid", label: a.colPaid, align: "end", render: (i: InvoiceT) => <Ltr className="tabular-nums">{invoiceMoney(i, i.amount_paid)}</Ltr> },
              { key: "status", label: t.common.status, render: (i: InvoiceT) => a.invoiceStatus[i.status as keyof typeof a.invoiceStatus] ?? i.status },
              { key: "pdf", label: c.pdf, align: "end", render: (i: InvoiceT) => (
                <button onClick={() => invoicePdf(i)} className="text-gold hover:underline text-xs">{c.pdf}</button>
              ) },
            ]}
            rows={invoices}
            rowKey={(i) => i.id}
            empty={a.noInvoices}
          />
        </SectionCard>
      )}

      <SectionCard title={a.newCustomer}>
        <div className="flex flex-wrap gap-2 items-center">
          <Input placeholder={a.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} className="w-48" />
          <Input placeholder={a.creditLimitPlaceholder} value={limit} onChange={(e) => setLimit(e.target.value)} className="w-64" />
          <Button variant="outline" onClick={create} disabled={busy || !name}>{a.createBtn}</Button>
        </div>
      </SectionCard>
    </div>
  );
}

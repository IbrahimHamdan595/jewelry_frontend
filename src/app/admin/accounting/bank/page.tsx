"use client";

import { useEffect, useState } from "react";
import { bank, BankAccountT } from "@/lib/accounting";
import { formatLBP, today } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { PageHeader } from "@/components/accounting/PageHeader";
import { SectionCard } from "@/components/accounting/SectionCard";
import { ActionBar } from "@/components/accounting/ActionBar";
import { DataTable } from "@/components/accounting/DataTable";
import { Money } from "@/components/accounting/Money";
import { Ltr } from "@/components/shared/Ltr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, type Failure } from "@/components/accounting/ErrorNote";

const SELECT = "border border-gray-200 rounded px-3 py-2.5 text-sm bg-white focus:border-gold focus:outline-none";

export default function BankPage() {
  const { t } = useLang();
  const a = t.accounting.bank;
  const c = t.accounting.common;

  const [accounts, setAccounts] = useState<BankAccountT[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [name, setName] = useState("");
  const [ccy, setCcy] = useState("USD");
  const [type, setType] = useState("BANK");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [destAmount, setDestAmount] = useState("");
  const [tDate, setTDate] = useState(today());
  // The entry number of the last transfer; worded when it is shown.
  const [postedEntry, setPostedEntry] = useState<string | null>(null);

  async function load() {
    try { setAccounts((await bank.cashPosition()).accounts); }
    catch (e) { setFailure({ err: e, during: "load" }); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function adopt() {
    setFailure(null);
    try { await bank.adoptSeeded(); await load(); }
    catch (e) { setFailure({ err: e, during: "action" }); }
  }
  async function create() {
    setFailure(null);
    try { await bank.createAccount({ name, account_type: type, currency: ccy }); setName(""); await load(); }
    catch (e) { setFailure({ err: e, during: "action" }); }
  }
  async function doTransfer() {
    setFailure(null); setPostedEntry(null);
    try {
      const r = await bank.transfer({ from_account_id: from, to_account_id: to, amount,
        dest_amount: destAmount || undefined, memo: "transfer", entry_date: tDate });
      setPostedEntry(r.entry_no); setDestAmount(""); await load();
    } catch (e) { setFailure({ err: e, during: "action" }); }
  }

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        eyebrow={a.eyebrow}
        title={a.title}
        description={a.description}
        actions={<Button variant="outline" onClick={adopt}>{a.adoptSeeded}</Button>}
      />
      <ErrorNote failure={failure} />

      <SectionCard title={a.title} flush>
        <DataTable
          columns={[
            { key: "name", label: a.colAccount },
            { key: "account_type", label: a.colType },
            { key: "currency", label: a.colCcy },
            { key: "balance_money", label: a.colBalance, align: "end", render: (r: BankAccountT) => r.currency === "LBP" && Number(r.balance_money) ? <Ltr className="tabular-nums">{formatLBP(r.balance_money)}</Ltr> : <Money value={r.balance_money} dash /> },
            { key: "balance_base", label: a.colUsdBase, align: "end", render: (r: BankAccountT) => <Money value={r.balance_base} dash /> },
            { key: "last_reconciled_at", label: a.colLastReconciled, render: (r: BankAccountT) => r.last_reconciled_at ? r.last_reconciled_at.slice(0, 10) : "—" },
          ]}
          rows={accounts}
          rowKey={(r) => r.id}
          empty={a.empty}
          loading={loading}
        />
      </SectionCard>

      <SectionCard title={a.newAccount}>
        <div className="flex flex-wrap gap-2 items-center">
          <Input placeholder={a.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} className="w-48" />
          <select value={type} onChange={(e) => setType(e.target.value)} className={SELECT}>
            <option>BANK</option><option>CASH</option><option>PETTY_CASH</option>
          </select>
          <select value={ccy} onChange={(e) => setCcy(e.target.value)} className={SELECT}>
            <option>USD</option><option>LBP</option>
          </select>
          <Button variant="outline" onClick={create} disabled={!name}>{c.create}</Button>
        </div>
      </SectionCard>

      <SectionCard title={a.transfer}>
        <ActionBar hint={a.transferHint}>
          <select value={from} onChange={(e) => setFrom(e.target.value)} className={SELECT}>
            <option value="">{c.from}…</option>{accounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name} ({acc.currency})</option>)}
          </select>
          <select value={to} onChange={(e) => setTo(e.target.value)} className={SELECT}>
            <option value="">{c.account}…</option>{accounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name} ({acc.currency})</option>)}
          </select>
          <Input placeholder={a.amountPlaceholder} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-40 text-end" />
          <Input placeholder={a.destAmountPlaceholder} value={destAmount} onChange={(e) => setDestAmount(e.target.value)} className="w-48 text-end" />
          <Input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)} className="w-auto" />
          <Button onClick={doTransfer} disabled={!from || !to || !amount}>{a.transfer}</Button>
          {postedEntry && <span role="status" className="text-sm text-green-700 ms-1">{t.accounting.extra.posted(postedEntry)}</span>}
        </ActionBar>
      </SectionCard>
    </div>
  );
}

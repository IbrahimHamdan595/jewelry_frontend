"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { AlertTriangle, ArrowRight, Settings as SettingsIcon } from "lucide-react";
import { apiFetcher } from "@/lib/api-client";
import { getStoredUser } from "@/lib/auth";
import { canAccess } from "@/lib/access";
import { firstOfMonth, today } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { PageHeader } from "@/components/accounting/PageHeader";
import { accountingGroups } from "@/components/accounting/nav";
import { Money } from "@/components/accounting/Money";
import { Ltr } from "@/components/shared/Ltr";
import type { BankAccountT, StatementLineT } from "@/lib/accounting";
import type { LedgerVerify, Settings } from "@/types/api";

type ChainState = "loading" | "error" | "empty" | "intact" | "broken";
type AutoPostState = "on" | "off" | "unknown";
type Buckets = Record<string, string>;
type ArAging = { totals: Buckets; grand_total: string };
type ApAging = { cash_total: string; metal_owed_by_karat: Record<string, string> };
type Income = { revenue: string; cogs: string; gross_profit: string; operating_expenses: string; other_income_expense: string; net_profit: string };
type ByCategory = { accounts: StatementLineT[]; total: string };

const sum = (xs: (string | undefined)[]) => xs.reduce((n, x) => n + (Number(x) || 0), 0);
const karatLabel = (k: string) => k.replace(/^K(\d+)$/, "$1K");

export default function AccountingHome() {
  const { t } = useLang();
  const a = t.accounting;
  const l = a.landing;
  const [user, setUser] = useState<ReturnType<typeof getStoredUser>>(null);
  useEffect(() => { setUser(getStoredUser()); }, []);

  const from = firstOfMonth();
  const to = today();
  const { data: settings } = useSWR<Settings>("/settings", apiFetcher);
  const { data: verify, error: verifyError } = useSWR<LedgerVerify>("/accounting/ledger/verify", apiFetcher);
  const cash = useSWR<{ accounts: BankAccountT[] }>("/accounting/bank/cash-position", apiFetcher);
  const ar = useSWR<ArAging>(`/accounting/ar/aging?as_of=${to}`, apiFetcher);
  const ap = useSWR<ApAging>(`/accounting/ap/aging?as_of=${to}`, apiFetcher);
  const income = useSWR<Income>(`/accounting/statements/income-statement?start=${from}&end=${to}`, apiFetcher);
  const spend = useSWR<ByCategory>(`/accounting/expenses/reports/by-category?from=${from}&until=${to}`, apiFetcher);

  // The three states the hub must keep apart: empty, broken, and "could not
  // check". Only the last two are problems; an empty ledger is a fact.
  const chain: ChainState =
    verifyError && !verify ? "error"
    : !verify ? "loading"
    : verify.status === "empty" ? "empty"
    : verify.status === "intact" && verify.head_matches ? "intact"
    : "broken";

  // Absent ≠ off. Until the backend exposes the flag (NEX-52) we say so.
  const flag = settings?.accounting_auto_post_enabled;
  const autoPost: AutoPostState = flag === true ? "on" : flag === false ? "off" : "unknown";

  const chainLabel: Record<ChainState, string> = {
    loading: "…",
    error: l.couldNotVerify,
    empty: l.noEntriesYet,
    intact: a.common.intact,
    broken: a.common.broken,
  };
  const badgeClass: Record<ChainState, string> = {
    loading: "bg-gray-100 text-gray-400",
    error: "bg-amber-50 text-amber-700",
    empty: "bg-gray-100 text-gray-600",
    intact: "bg-green-50 text-green-700",
    broken: "bg-red-50 text-red-700",
  };
  const autoPostLabel: Record<AutoPostState, string> = { on: l.on, off: l.off, unknown: l.notReported };

  const canOpenSettings = !!user && canAccess(user.role, "/admin/settings");
  const settingsLink = canOpenSettings && (
    <Link
      href="/admin/settings"
      className="inline-flex items-center gap-1.5 font-medium text-gold-dark underline-offset-4 hover:underline"
    >
      <SettingsIcon className="w-3.5 h-3.5" aria-hidden />
      {l.openSettings}
    </Link>
  );

  const accounts = cash.data?.accounts ?? [];
  const goldOwed = Object.entries(ap.data?.metal_owed_by_karat ?? {}).filter(([, g]) => Number(g) !== 0);
  const netProfit = Number(income.data?.net_profit ?? 0);

  // The accountant has these in the sidebar already; the admin's sidebar has only "Accounting".
  const groups = user && user.role !== "ACCOUNTANT" ? accountingGroups(l, user.role) : [];

  return (
    <div className="p-6 space-y-8">
      <PageHeader
        className="mb-0"
        title={l.title}
        description={autoPost === "on" ? l.descriptionOn : autoPost === "unknown" ? l.descriptionUnknown : undefined}
        actions={chain !== "loading" && (
          <span data-testid="chain-badge" className={`text-xs px-3 py-1 rounded-full font-medium ${badgeClass[chain]}`}>
            {a.common.ledgerChain}: {chainLabel[chain]}
          </span>
        )}
      />

      {/* Off is the one state that explains every zero below, so it leads. */}
      {autoPost === "off" && (
        <div role="status" className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" aria-hidden />
          <p className="flex-1 min-w-[16rem] leading-relaxed">{l.descriptionOff}</p>
          {settingsLink}
        </div>
      )}

      <section aria-labelledby="acct-month" className="space-y-3">
        <h2 id="acct-month" className="text-sm font-semibold text-gray-900">{l.thisMonth}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden rounded-xl border border-gray-100 bg-gray-100 shadow-sm">
          <Figure href="/admin/accounting/bank" label={l.cashTitle} failed={!!cash.error && !cash.data} failedText={l.couldNotLoad}
            value={cash.data && <Money value={sum(accounts.map((x) => x.balance_base ?? x.balance_money))} />}
            sub={cash.data && (accounts.length ? l.cashAccounts(accounts.length) : l.noCashAccounts)} />
          <Figure href="/admin/accounting/receivables" label={l.owedToYou} failed={!!ar.error && !ar.data} failedText={l.couldNotLoad}
            value={ar.data && <Money value={ar.data.grand_total} />}
            sub={ar.data && <>{l.olderThan30}: <Money value={sum([ar.data.totals["31_60"], ar.data.totals["61_90"], ar.data.totals["90_plus"]])} /></>} />
          <Figure href="/admin/accounting/payables" label={l.youOwe} failed={!!ap.error && !ap.data} failedText={l.couldNotLoad}
            value={ap.data && <Money value={ap.data.cash_total} />}
            sub={ap.data && goldOwed.length > 0 && (
              <>{l.goldOwed}: {goldOwed.map(([k, g], i) => (
                <span key={k}>{i > 0 && " · "}<Ltr className="tabular-nums">{karatLabel(k)} {g} g</Ltr></span>
              ))}</>
            )} />
          <Figure href="/admin/accounting/statements" label={l.netProfitMonth} failed={!!income.error && !income.data} failedText={l.couldNotLoad}
            tone={netProfit > 0 ? "text-green-700" : netProfit < 0 ? "text-red-600" : undefined}
            value={income.data && <Money value={income.data.net_profit} />} />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <Panel className="lg:col-span-3" title={l.incomeTitle} link={{ href: "/admin/accounting/statements", text: l.fullIncomeStatement }}>
          {income.error && !income.data ? <p className="text-sm text-amber-700">{l.couldNotLoad}</p> : (
            <dl className="text-sm">
              <Row label={l.revenue} value={income.data?.revenue} />
              <Row label={l.cogs} value={income.data?.cogs} />
              <Row label={l.grossProfit} value={income.data?.gross_profit} strong />
              <Row label={l.opex} value={income.data?.operating_expenses} />
              <Row label={l.otherIncome} value={income.data?.other_income_expense} />
              <Row label={l.netProfit} value={income.data?.net_profit} strong total />
            </dl>
          )}
        </Panel>

        <Panel className="lg:col-span-2" title={l.topExpenses} link={{ href: "/admin/accounting/expenses", text: l.allExpenses }}>
          <TopExpenses data={spend.data} failed={!!spend.error && !spend.data} empty={l.noExpenses} failedText={l.couldNotLoad} />
        </Panel>
      </div>

      {groups.length > 0 && <section aria-labelledby="acct-pages" className="space-y-3">
        <h2 id="acct-pages" className="text-sm font-semibold text-gray-900">{l.pagesTitle}</h2>
        <nav aria-labelledby="acct-pages" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-6 gap-y-5 rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          {groups.map((g) => (
            <div key={g.key}>
              <h3 className="text-xs font-semibold text-gray-500 mb-1.5">{g.title}</h3>
              <ul className="space-y-0.5">
                {g.links.map((c) => (
                  <li key={c.href}>
                    {/* The one-line explainer stays a hover hint; the page itself explains the rest. */}
                    <Link
                      href={c.href}
                      title={c.desc}
                      className="group -mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-gray-800 transition-colors hover:bg-gold/10 hover:text-gold-dark focus-visible:outline-2 focus-visible:outline-gold"
                    >
                      <c.icon className="w-4 h-4 shrink-0 text-gray-400 group-hover:text-gold-dark" aria-hidden />
                      {c.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </section>}

      {/* The bookkeeping facts behind the badge, kept for whoever audits the books. */}
      <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-gray-500">
        <div className="flex gap-1.5">
          <dt>{l.entriesLabel}:</dt>
          <dd data-testid="ledger-entries" className="font-medium text-gray-800 tabular-nums">{verify ? verify.head_row_count : "—"}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{l.chainLabel}:</dt>
          <dd className={`font-medium ${chain === "broken" ? "text-red-600" : chain === "error" ? "text-amber-700" : "text-gray-800"}`}>{chainLabel[chain]}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{l.autoPostLabel}:</dt>
          <dd data-testid="ledger-autopost" className={`font-medium ${autoPost === "on" ? "text-green-700" : autoPost === "off" ? "text-amber-700" : "text-gray-500"}`}>
            {autoPostLabel[autoPost]}
          </dd>
        </div>
        {autoPost !== "off" && settingsLink}
      </dl>
    </div>
  );
}

/** One headline figure; the whole cell opens the page behind it. */
function Figure({ href, label, value, sub, tone, failed, failedText }: {
  href: string; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string; failed: boolean; failedText: string;
}) {
  return (
    <Link href={href} className="group block bg-white p-5 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold">
      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
        {label}
        <ArrowRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gold-dark rtl:rotate-180" aria-hidden />
      </div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums ${failed ? "text-amber-700 text-base" : tone ?? "text-gray-900"}`}>
        {failed ? failedText : value ?? <span className="text-gray-300">—</span>}
      </div>
      {!failed && sub && <div className="mt-1 text-xs text-gray-500">{sub}</div>}
    </Link>
  );
}

function Panel({ title, link, className, children }: { title: string; link: { href: string; text: string }; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-gray-100 bg-white p-5 shadow-sm ${className ?? ""}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        <Link href={link.href} className="text-xs font-medium text-gold-dark underline-offset-4 hover:underline">{link.text}</Link>
      </div>
      {children}
    </section>
  );
}

function Row({ label, value, strong, total }: { label: string; value: string | undefined; strong?: boolean; total?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2 ${strong ? "border-t border-gray-100 font-semibold text-gray-900" : "text-gray-600"} ${total ? "text-base" : ""}`}>
      <dt>{label}</dt>
      <dd>{value === undefined ? <span className="text-gray-300">—</span> : <Money value={value} />}</dd>
    </div>
  );
}

function TopExpenses({ data, failed, empty, failedText }: { data: ByCategory | undefined; failed: boolean; empty: string; failedText: string }) {
  if (failed) return <p className="text-sm text-amber-700">{failedText}</p>;
  if (!data) return <p className="text-sm text-gray-300">—</p>;
  const top = [...data.accounts].filter((x) => Number(x.amount) > 0).sort((x, y) => Number(y.amount) - Number(x.amount)).slice(0, 5);
  if (!top.length) return <p className="text-sm text-gray-500">{empty}</p>;
  const max = Number(top[0].amount);
  return (
    <ul className="space-y-3">
      {top.map((x) => (
        <li key={x.code} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-gray-700 truncate">{x.name}</span>
            <Money value={x.amount} className="text-gray-900" />
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-gold" style={{ width: `${(Number(x.amount) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

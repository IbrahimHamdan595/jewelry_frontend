import {
  ArrowDownLeft, ArrowUpRight, BookOpen, CalendarCheck, FileText, Flag, Gauge, Landmark, ListTree, NotebookPen, Percent,
  Receipt, Scale, type LucideIcon,
} from "lucide-react";
import type { Translations } from "@/i18n/en";
import type { Role } from "@/types/api";

export type AccountingLink = { href: string; title: string; desc: string; icon: LucideIcon };
export type AccountingGroup = { key: string; title: string; links: AccountingLink[] };

/**
 * The accounting pages by the work they serve, as Odoo and QuickBooks group theirs.
 * One list for the accounting home and the accountant's sidebar, so the two never disagree.
 */
export function accountingGroups(l: Translations["accounting"]["landing"], role: Role | undefined): AccountingGroup[] {
  return [
    { key: "customers", title: l.groupCustomers, links: [
      { href: "/admin/accounting/receivables", title: l.receivablesTitle, desc: l.receivablesDesc, icon: ArrowDownLeft },
    ] },
    { key: "suppliers", title: l.groupSuppliers, links: [
      { href: "/admin/accounting/payables", title: l.payablesTitle, desc: l.payablesDesc, icon: ArrowUpRight },
      { href: "/admin/accounting/expenses", title: l.expensesTitle, desc: l.expensesDesc, icon: Receipt },
    ] },
    { key: "bank", title: l.groupBank, links: [
      { href: "/admin/accounting/bank", title: l.bankTitle, desc: l.bankDesc, icon: Landmark },
    ] },
    { key: "reports", title: l.groupReports, links: [
      { href: "/admin/accounting/statements", title: l.statementsTitle, desc: l.statementsDesc, icon: FileText },
      { href: "/admin/accounting/trial-balance", title: l.trialBalanceTitle, desc: l.trialBalanceDesc, icon: Scale },
      { href: "/admin/accounting/general-ledger", title: l.generalLedgerTitle, desc: l.generalLedgerDesc, icon: BookOpen },
      { href: "/admin/accounting/kpis", title: l.kpisTitle, desc: l.kpisDesc, icon: Gauge },
      { href: "/admin/accounting/tax", title: l.taxTitle, desc: l.taxDesc, icon: Percent },
    ] },
    { key: "accountant", title: l.groupAccountant, links: [
      { href: "/admin/accounting/journal", title: l.journalTitle, desc: l.journalDesc, icon: NotebookPen },
      { href: "/admin/accounting/chart-of-accounts", title: l.coaTitle, desc: l.coaDesc, icon: ListTree },
      { href: "/admin/accounting/periods", title: l.periodsTitle, desc: l.periodsDesc, icon: CalendarCheck },
      // the backend route is admin-only
      ...(role === "ADMIN" ? [{ href: "/admin/accounting/opening", title: l.openingTitle, desc: l.openingDesc, icon: Flag }] : []),
    ] },
  ];
}

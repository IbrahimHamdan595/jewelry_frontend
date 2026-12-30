import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AdminLayout from "@/app/admin/layout";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

const nav = vi.hoisted(() => ({ pathname: "/admin/accounting", push: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, back: nav.back }),
}));

/** Opens every closed sidebar section, so all the links a role may use are on screen. */
const expandAll = () => screen.queryAllByRole("button", { expanded: false }).filter((b) => b.closest("nav")).forEach((b) => fireEvent.click(b));

function renderAs(role: string | null) {
  sessionStorage.clear();
  if (role) sessionStorage.setItem("mz_user", JSON.stringify({ id: "u1", email: "x@y.z", name: "X", role, is_active: true }));
  render(<AdminLayout><div>page</div></AdminLayout>);
}

const link = (name: RegExp) => screen.queryByRole("link", { name });

describe("admin navigation by role", () => {
  beforeEach(() => sessionStorage.clear());

  it("ADMIN sees every section", () => {
    renderAs("ADMIN");
    expandAll();
    for (const n of [/dashboard/i, /products/i, /suppliers/i, /settings/i, /audit ledger/i, /accounting/i]) {
      expect(link(n), String(n)).toBeInTheDocument();
    }
  });

  it("ADMIN sees the links grouped: Sales, Stock, Purchasing, Finance, then Settings on its own", () => {
    renderAs("ADMIN");
    const group = (name: string) => screen.getByRole("group", { name });
    const linksIn = (el: HTMLElement) => Array.from(el.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(linksIn(group(en.nav.groupSales))).toEqual(["/admin/dashboard", "/admin/orders", "/pos/cashier", "/admin/customers"]);
    expect(linksIn(group(en.nav.groupStock))).toEqual([
      "/admin/products", "/admin/categories", "/admin/qr-labels", "/admin/inventory", "/admin/stock-take", "/admin/ledger",
    ]);
    expect(linksIn(group(en.nav.groupPurchasing))).toEqual(["/admin/suppliers", "/admin/accounts-payable"]);
    expect(linksIn(group(en.nav.groupFinance))).toEqual(["/admin/accounting", "/admin/zakat", "/admin/gold-price"]);
    expect(link(/settings/i)).toBeInTheDocument();
  });

  it("shows no links until the user is known", () => {
    renderAs(null);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

function renderIn(lang: "en" | "ar", role = "ADMIN") {
  sessionStorage.clear();
  // AuthUser as POST /auth/login returns it (app/schemas/auth.py: UserOut).
  sessionStorage.setItem("mz_user", JSON.stringify({ id: "u1", email: "owner@fawazelnamel.com", name: "Fawaz", role, is_active: true }));
  return render(<LanguageProvider initialLang={lang}><AdminLayout><div>page</div></AdminLayout></LanguageProvider>);
}

describe("sidebar sections fold", () => {
  beforeEach(() => { sessionStorage.clear(); nav.pathname = "/admin/accounting"; });

  it("start closed, except the one holding the current page; the arrow button opens and closes one", () => {
    renderAs("ADMIN");
    const finance = screen.getByRole("button", { name: en.nav.groupFinance });
    expect(finance).toHaveAttribute("aria-expanded", "true");
    expect(link(/^accounting$/i)).toBeInTheDocument();
    const stock = screen.getByRole("button", { name: en.nav.groupStock });
    expect(stock).toHaveAttribute("aria-expanded", "false");
    expect(link(/^products$/i)).toBeNull();
    fireEvent.click(stock);
    expect(stock).toHaveAttribute("aria-expanded", "true");
    expect(link(/^products$/i)).toBeInTheDocument();
    fireEvent.click(finance);
    expect(link(/^accounting$/i)).toBeNull();
    // Settings has no heading: always there
    expect(link(/settings/i)).toBeInTheDocument();
  });
});

describe("the header's back button", () => {
  beforeEach(() => { sessionStorage.clear(); nav.push.mockClear(); nav.back.mockClear(); });

  it("opened directly, it goes up to the section's page", () => {
    nav.pathname = "/admin/accounting/journal";
    renderAs("ADMIN");
    fireEvent.click(screen.getByRole("button", { name: en.common.back }));
    expect(nav.push).toHaveBeenCalledWith("/admin/accounting");
    expect(nav.back).not.toHaveBeenCalled();
  });

  it.each(["/admin/orders", "/admin/inventory/lots"])("%s (a section's own page, or an inventory tab) goes to the dashboard when there is no history here", (path) => {
    nav.pathname = path;
    renderAs("ADMIN");
    fireEvent.click(screen.getByRole("button", { name: en.common.back }));
    expect(nav.push).toHaveBeenCalledWith("/admin/dashboard");
  });

  it.each(["/admin/dashboard", "/admin/customers/c1", "/admin/suppliers/s1", "/admin/suppliers/s1/purchases/new", "/admin/stock-take/t1"])(
    "%s: no header back (the dashboard, or a page with its own labelled way back)",
    (path) => {
      nav.pathname = path;
      renderAs("ADMIN");
      expect(screen.queryByRole("button", { name: en.common.back })).toBeNull();
    },
  );
});

describe("admin navigation in Arabic (NEX-64)", () => {
  beforeEach(() => { nav.pathname = "/admin/accounting"; });
  beforeEach(() => sessionStorage.clear());

  it("every sidebar entry is Arabic — Accounting and Audit Ledger included", () => {
    renderIn("ar");
    expandAll();
    const names = screen.getAllByRole("link").map((a) => a.textContent ?? "");
    expect(names).toHaveLength(16);
    expect(names).toContain(ar.nav.accounting);
    expect(screen.getByRole("link", { name: ar.nav.cashierDesk })).toHaveAttribute("href", "/pos/cashier");
    expect(screen.getByRole("link", { name: ar.nav.customers })).toHaveAttribute("href", "/admin/customers");
    expect(names).toContain(ar.nav.auditLedger);
    // "QR" is a format name; everything else is Arabic.
    expect(names.filter((name) => /[A-Za-z]{2,}/.test(name.replace("QR", "")))).toEqual([]);
    for (const name of names) expect(name).toMatch(/[\u0600-\u06FF]/);
  });

  it("the page heading follows the section, in Arabic", () => {
    renderIn("ar"); // usePathname is /admin/accounting
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ar.nav.accounting);
  });

  it("in Arabic the layout row is not reversed", () => {
    // dir="rtl" already lays the row out right to left; a reverse puts the sidebar back on the left.
    const { container } = renderIn("ar");
    const root = container.querySelector("aside")!.parentElement!;
    expect(root).toHaveClass("flex");
    expect(root).not.toHaveClass("flex-row-reverse");
  });

  it("keeps the English wording it had", () => {
    renderIn("en");
    expandAll();
    expect(screen.getByRole("link", { name: "Accounting" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Audit Ledger" })).toBeInTheDocument();
    expect(en.nav.accounting).toBe("Accounting");
  });
});

describe("admin mobile drawer (NEX-64)", () => {
  beforeEach(() => sessionStorage.clear());

  const backdrop = (root: HTMLElement) => root.querySelector(".bg-black\\/50");

  it.each([["en", en], ["ar", ar]] as const)("%s: the menu and close buttons are named, and say whether the drawer is open", (lang, dict) => {
    const { container } = renderIn(lang);
    const menu = screen.getByRole("button", { name: dict.nav.openMenu });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(backdrop(container)).toBeNull();

    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(backdrop(container)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: dict.nav.closeMenu }));
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(backdrop(container)).toBeNull();
  });

  it("Escape closes the drawer; so does a click on the backdrop, which is not itself a control", () => {
    const { container } = renderIn("en");
    const menu = screen.getByRole("button", { name: en.nav.openMenu });

    fireEvent.click(menu);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(backdrop(container)).toBeNull();

    fireEvent.click(menu);
    expect(backdrop(container)).toHaveAttribute("role", "presentation");
    fireEvent.click(backdrop(container) as Element);
    expect(backdrop(container)).toBeNull();
  });

  it("every button in the shell has an accessible name", () => {
    renderIn("ar");
    for (const button of screen.getAllByRole("button")) expect(button).toHaveAccessibleName();
  });

  it("looks as it did: the same backdrop classes", () => {
    const { container } = renderIn("en");
    fireEvent.click(screen.getByRole("button", { name: en.nav.openMenu }));
    expect(backdrop(container)).toHaveClass("fixed", "inset-0", "bg-black/50", "z-20", "md:hidden");
  });
});

describe("the accountant's sidebar is the accounting app's own menu", () => {
  beforeEach(() => { sessionStorage.clear(); nav.pathname = "/admin/accounting"; nav.push.mockClear(); });
  const hrefs = (el: HTMLElement) => Array.from(el.querySelectorAll("a")).map((a) => a.getAttribute("href"));
  const l = en.accounting.landing;

  it("dashboard first, then every accounting page by its work, all open; no admin pages, no opening balances", () => {
    renderAs("ACCOUNTANT");
    expect(link(new RegExp(`^${en.nav.dashboard}$`))).toHaveAttribute("href", "/admin/accounting");
    const group = (name: string) => screen.getByRole("group", { name });
    expect(hrefs(group(l.groupCustomers))).toEqual(["/admin/accounting/receivables"]);
    expect(hrefs(group(l.groupSuppliers))).toEqual(["/admin/accounting/payables", "/admin/accounting/expenses"]);
    expect(hrefs(group(l.groupBank))).toEqual(["/admin/accounting/bank"]);
    expect(hrefs(group(l.groupReports))).toEqual([
      "/admin/accounting/statements", "/admin/accounting/trial-balance", "/admin/accounting/general-ledger", "/admin/accounting/kpis", "/admin/accounting/tax",
    ]);
    expect(hrefs(group(l.groupAccountant))).toEqual(["/admin/accounting/journal", "/admin/accounting/chart-of-accounts", "/admin/accounting/periods"]);
    for (const g of [en.nav.groupSales, en.nav.groupStock, en.nav.groupPurchasing, en.nav.groupFinance]) {
      expect(screen.queryByRole("group", { name: g }), g).toBeNull();
    }
    expect(link(/settings|products|zakat|gold price/i)).toBeNull();
  });

  it("on their home there is no back button: there is nowhere above it", () => {
    renderAs("ACCOUNTANT");
    expect(screen.queryByRole("button", { name: en.common.back })).toBeNull();
  });

  it("on a sub-page the page's own link is lit and named in the header, and back goes up to their home", () => {
    nav.pathname = "/admin/accounting/journal";
    renderAs("ACCOUNTANT");
    expect(link(new RegExp(`^${l.journalTitle}$`))).toHaveClass("bg-gold/15");
    expect(link(new RegExp(`^${en.nav.dashboard}$`))).not.toHaveClass("bg-gold/15");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(l.journalTitle);
    fireEvent.click(screen.getByRole("button", { name: en.common.back }));
    expect(nav.push).toHaveBeenCalledWith("/admin/accounting");
  });

  it("an accountant on the accounting home is never sent to the admin dashboard", () => {
    nav.pathname = "/admin/accounting/periods";
    renderAs("ACCOUNTANT");
    fireEvent.click(screen.getByRole("button", { name: en.common.back }));
    expect(nav.push).not.toHaveBeenCalledWith("/admin/dashboard");
  });
});

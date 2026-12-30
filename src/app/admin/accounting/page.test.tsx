import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import AccountingHome from "@/app/admin/accounting/page";
import { LanguageProvider } from "@/context/LanguageContext";
import { firstOfMonth, today } from "@/lib/utils";
import ar from "@/i18n/ar";

type SwrState = { data?: unknown; error?: unknown; isLoading?: boolean };
const swr = vi.hoisted(() => ({ byKey: {} as Record<string, SwrState> }));
vi.mock("swr", () => ({
  default: (key: string) => ({ data: undefined, error: undefined, isLoading: false, isValidating: false, mutate: vi.fn(), ...(swr.byKey[key] ?? {}) }),
}));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn(), api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

const SETTINGS = "/settings";
const VERIFY = "/accounting/ledger/verify";
const empty = { status: "empty", head_matches: true, head_row_count: 0 };
const intact = { status: "intact", head_matches: true, head_row_count: 12 };

function setUser(role: string | null) {
  sessionStorage.clear();
  if (role) sessionStorage.setItem("mz_user", JSON.stringify({ id: "u1", email: "x@y.z", name: "X", role, is_active: true }));
}

describe("accounting hub ledger state", () => {
  beforeEach(() => {
    swr.byKey = {};
    setUser("ADMIN");
  });

  it("with auto-post off and an empty ledger, says so plainly", () => {
    swr.byKey = { [SETTINGS]: { data: { accounting_auto_post_enabled: false } }, [VERIFY]: { data: empty } };
    render(<AccountingHome />);
    expect(screen.getByText(/auto-posting is off/i)).toBeInTheDocument();
    expect(screen.queryByText(/every sale, purchase, and payment is recorded here/i)).toBeNull();
    expect(screen.getByTestId("chain-badge")).toHaveTextContent(/no entries yet/i);
  });

  it("with auto-post on and an intact chain, shows the verified status", () => {
    swr.byKey = { [SETTINGS]: { data: { accounting_auto_post_enabled: true } }, [VERIFY]: { data: intact } };
    render(<AccountingHome />);
    expect(screen.getByText(/is recorded here/i)).toBeInTheDocument();
    expect(screen.getByTestId("chain-badge")).toHaveTextContent(/intact/i);
    expect(screen.getByTestId("ledger-entries")).toHaveTextContent("12");
  });

  it("reads a broken chain as broken, not intact", () => {
    swr.byKey = { [SETTINGS]: { data: { accounting_auto_post_enabled: true } }, [VERIFY]: { data: { ...intact, head_matches: false } } };
    render(<AccountingHome />);
    expect(screen.getByTestId("chain-badge")).toHaveTextContent(/broken/i);
  });

  it("does not claim the ledger is empty when the verify call failed", () => {
    swr.byKey = { [SETTINGS]: { data: { accounting_auto_post_enabled: false } }, [VERIFY]: { error: new Error("503") } };
    render(<AccountingHome />);
    expect(screen.getByTestId("chain-badge")).toHaveTextContent(/couldn't verify/i);
    expect(screen.queryByText(/no entries yet/i)).toBeNull();
  });

  it("does not claim auto-post is off when the server does not report the flag", () => {
    swr.byKey = { [SETTINGS]: { data: { store_name: "Fawaz" } }, [VERIFY]: { data: empty } };
    render(<AccountingHome />);
    expect(screen.getByTestId("ledger-autopost")).toHaveTextContent(/not reported/i);
    expect(screen.queryByText(/auto-posting is off/i)).toBeNull();
  });

  it("offers the settings link to admins only", () => {
    swr.byKey = { [SETTINGS]: { data: { accounting_auto_post_enabled: false } }, [VERIFY]: { data: empty } };
    render(<AccountingHome />);
    expect(screen.getByRole("link", { name: /open settings/i })).toHaveAttribute("href", "/admin/settings");
  });

  it("hides the settings link from an accountant, who cannot open it", () => {
    setUser("ACCOUNTANT");
    swr.byKey = { [SETTINGS]: { data: { accounting_auto_post_enabled: false } }, [VERIFY]: { data: empty } };
    render(<AccountingHome />);
    expect(screen.queryByRole("link", { name: /open settings/i })).toBeNull();
  });
});

describe("accounting dashboard figures", () => {
  const from = firstOfMonth();
  const to = today();
  const keys = {
    cash: "/accounting/bank/cash-position",
    ar: `/accounting/ar/aging?as_of=${to}`,
    ap: `/accounting/ap/aging?as_of=${to}`,
    income: `/accounting/statements/income-statement?start=${from}&end=${to}`,
    spend: `/accounting/expenses/reports/by-category?from=${from}&until=${to}`,
  };
  const income = { revenue: "5000.00", cogs: "3000.00", gross_profit: "2000.00", operating_expenses: "800.00", other_income_expense: "0.00", net_profit: "1200.00" };

  beforeEach(() => {
    setUser("ADMIN");
    swr.byKey = {
      [SETTINGS]: { data: { accounting_auto_post_enabled: true } },
      [VERIFY]: { data: intact },
      [keys.cash]: { data: { accounts: [{ id: "c1", name: "Till", balance_base: "1500.50" }, { id: "b1", name: "Bank", balance_base: "2000.00" }] } },
      [keys.ar]: { data: { totals: { "0_30": "100.00", "31_60": "40.00", "61_90": "0.00", "90_plus": "10.00" }, grand_total: "150.00" } },
      [keys.ap]: { data: { cash_total: "700.00", metal_owed_by_karat: { K21: "10.000", K18: "0.000" } } },
      [keys.income]: { data: income },
      [keys.spend]: { data: { total: "800.00", accounts: [
        { code: "6100", name: "Rent", system_key: null, amount: "500.00" },
        { code: "6200", name: "Salaries", system_key: null, amount: "300.00" },
        { code: "6300", name: "Unused", system_key: null, amount: "0.00" },
      ] } },
    };
  });

  const figure = (label: RegExp) => screen.getByText(label).closest("a") as HTMLElement;

  it("sums cash, splits old receivables, shows gold owed per karat, each figure opening its page", () => {
    render(<AccountingHome />);
    expect(figure(/^Cash and bank/)).toHaveAttribute("href", "/admin/accounting/bank");
    expect(figure(/^Cash and bank/)).toHaveTextContent("$3,500.50");
    expect(figure(/^Cash and bank/)).toHaveTextContent("In 2 accounts");
    expect(figure(/^Customers owe you/)).toHaveTextContent("$150.00");
    expect(figure(/^Customers owe you/)).toHaveTextContent(/Older than 30 days: \$50\.00/);
    expect(figure(/^You owe suppliers/)).toHaveTextContent("$700.00");
    expect(figure(/^You owe suppliers/)).toHaveTextContent("21K 10.000 g");
    expect(figure(/^You owe suppliers/)).not.toHaveTextContent("18K"); // a zero karat is not owed
    expect(figure(/^Net profit this month/)).toHaveAttribute("href", "/admin/accounting/statements");
  });

  it("lists income lines and the biggest expenses, largest first, zeros left out", () => {
    render(<AccountingHome />);
    expect(screen.getByText("Gross profit").parentElement).toHaveTextContent("$2,000.00");
    expect(screen.getByText("Operating expenses").parentElement).toHaveTextContent("$800.00");
    const items = screen.getByText("Top expenses").closest("section")!.querySelectorAll("li");
    expect(Array.from(items).map((li) => li.textContent)).toEqual(["Rent$500.00", "Salaries$300.00"]);
  });

  it("says so when a figure fails to load, without inventing a zero", () => {
    swr.byKey[keys.ar] = { error: new Error("403") };
    render(<AccountingHome />);
    expect(figure(/^Customers owe you/)).toHaveTextContent("Couldn't load");
    expect(figure(/^Customers owe you/)).not.toHaveTextContent("$0.00");
  });

  it("says there are no expenses when the month has none", () => {
    swr.byKey[keys.spend] = { data: { total: "0.00", accounts: [] } };
    render(<AccountingHome />);
    expect(screen.getByText("No expenses recorded this month.")).toBeInTheDocument();
  });

  it("groups every page by workflow for the admin, opening balances included", () => {
    render(<AccountingHome />);
    const nav = screen.getByRole("navigation", { name: "All accounting pages" });
    for (const href of ["receivables", "payables", "expenses", "bank", "statements", "trial-balance", "general-ledger", "kpis", "tax", "journal", "chart-of-accounts", "periods"]) {
      expect(nav.querySelector(`a[href="/admin/accounting/${href}"]`), href).not.toBeNull();
    }
    expect(nav.querySelector('a[href="/admin/accounting/opening"]')).not.toBeNull();
    // one line per page: the explainer is a hover hint, not text under the link
    const receivables = nav.querySelector('a[href="/admin/accounting/receivables"]') as HTMLElement;
    expect(receivables).toHaveTextContent(/^Accounts Receivable$/);
    expect(receivables).toHaveAttribute("title", "Customers who bought on credit and owe you.");
  });

  it("leaves the page list to the accountant's sidebar", () => {
    setUser("ACCOUNTANT");
    render(<AccountingHome />);
    expect(screen.queryByRole("navigation", { name: "All accounting pages" })).toBeNull();
    expect(screen.getByText(/^Cash and bank/)).toBeInTheDocument();
  });

  it("renders in Arabic", () => {
    render(<LanguageProvider initialLang="ar"><AccountingHome /></LanguageProvider>);
    const l = ar.accounting.landing;
    for (const text of [l.thisMonth, l.cashTitle, l.owedToYou, l.youOwe, l.netProfitMonth, l.incomeTitle, l.topExpenses, l.pagesTitle, l.groupAccountant]) {
      expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
    }
    expect(screen.queryByText("Cash and bank")).toBeNull();
  });
});

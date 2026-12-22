import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import PeriodsPage from "@/app/admin/accounting/periods/page";
import { LanguageProvider } from "@/context/LanguageContext";
import ar from "@/i18n/ar";

const lib = vi.hoisted(() => ({
  listPeriods: vi.fn(),
  readiness: vi.fn(),
  closePeriod: vi.fn(() => Promise.resolve({})),
  openPeriod: vi.fn(() => Promise.resolve({})),
  yearPreview: vi.fn(),
  closeYear: vi.fn(),
}));
vi.mock("@/lib/accounting", () => ({
  accounting: { listPeriods: lib.listPeriods, openPeriod: lib.openPeriod, closePeriod: lib.closePeriod, reopenPeriod: vi.fn() },
  periodClose: { readiness: lib.readiness, yearPreview: lib.yearPreview, closeYear: lib.closeYear },
}));

const periods = [
  { id: "p9", year: 2026, period_no: 9, status: "OPEN", closed_at: null },
  { id: "p1", year: 2026, period_no: 1, status: "CLOSED", closed_at: "2026-02-01T00:00:00Z" },
];

function signInAs(role: "ADMIN" | "ACCOUNTANT") {
  sessionStorage.setItem("mz_user", JSON.stringify({ id: "u1", username: "u", role }));
}

async function renderPage(lang: "en" | "ar") {
  const view = render(<LanguageProvider initialLang={lang}><PeriodsPage /></LanguageProvider>);
  await screen.findAllByText("2026"); // the periods table has loaded
  return view;
}

describe("accounting periods i18n and labels (NEX-64)", () => {
  beforeEach(() => {
    signInAs("ADMIN");
    lib.listPeriods.mockResolvedValue({ items: periods });
    lib.openPeriod.mockClear();
  });

  it("names months and statuses in Arabic, matched to the right period", async () => {
    await renderPage("ar");
    const open = screen.getByText(ar.accounting.extra.periodStatus.OPEN).closest("tr") as HTMLElement;
    expect(within(open).getByText("أيلول")).toBeInTheDocument();
    const closed = screen.getByText(ar.accounting.extra.periodStatus.CLOSED).closest("tr") as HTMLElement;
    expect(within(closed).getByText("كانون الثاني")).toBeInTheDocument();
    for (const english of ["OPEN", "CLOSED", "Sep", "Jan"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
  });

  it("still sends the month's number when a period is opened by its Arabic name", async () => {
    await renderPage("ar");
    const month = screen.getByLabelText(ar.accounting.periods.month);
    expect(within(month).getAllByRole("option")).toHaveLength(12);
    fireEvent.change(month, { target: { value: String(ar.accounting.extra.months.indexOf("آذار") + 1) } });
    fireEvent.change(screen.getAllByLabelText(ar.accounting.periods.year)[0], { target: { value: "2027" } });
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.periods.openPeriod }));
    expect(lib.openPeriod).toHaveBeenCalledWith(2027, 3);
  });

  it("gives the actions column a name for screen readers", async () => {
    await renderPage("ar");
    expect(screen.getByRole("columnheader", { name: ar.common.actions })).toBeInTheDocument();
  });

  it("reports the year-end close in Arabic", async () => {
    lib.yearPreview.mockResolvedValue({ net_income: "1200.00", already_closed: false, lines: [] });
    lib.closeYear.mockResolvedValue({ entry_id: "e1", entry_no: "JE-000123", opened_periods: Array(12).fill("x") });
    await renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.periods.preview }));
    fireEvent.click(await screen.findByRole("button", { name: `${ar.accounting.periods.closeYear} 2026` }));
    expect(await screen.findByText(ar.accounting.extra.yearClosed(2026, "JE-000123", 12, 2027))).toBeInTheDocument();
  });

  it("reads exactly as before in English", async () => {
    lib.yearPreview.mockResolvedValue({ net_income: "1200.00", already_closed: false, lines: [] });
    lib.closeYear.mockResolvedValue({ entry_id: "e1", entry_no: "JE-000123", opened_periods: Array(12).fill("x") });
    await renderPage("en");
    expect(within(screen.getByText("OPEN").closest("tr") as HTMLElement).getByText("Sep")).toBeInTheDocument();
    expect(within(screen.getByText("CLOSED").closest("tr") as HTMLElement).getByText("Jan")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Month")).getAllByRole("option").map((o) => o.textContent)).toEqual(
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    );
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Close Year 2026" }));
    expect(await screen.findByText("Year 2026 closed — entry JE-000123. Opened 12 periods for 2027.")).toBeInTheDocument();
  });
});

// A year that ended in a loss: the net income in the year-end preview is
// negative, and it sits inside an Arabic sentence.
describe("accounting periods — a net loss keeps its sign in front", () => {
  beforeEach(() => { lib.listPeriods.mockResolvedValue({ items: periods }); });

  it("the previewed net income is isolated left-to-right after its Arabic label", async () => {
    lib.yearPreview.mockResolvedValue({ net_income: "-3420.50", already_closed: false, lines: [] });
    await renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.periods.preview }));
    const figure = await screen.findByText("-3420.50", { selector: "bdi" });
    expect(figure).toHaveAttribute("dir", "ltr");
    expect(figure.closest("div")).toHaveTextContent(`${ar.accounting.periods.netIncome}: -3420.50`);
  });
});

const readiness = (over: object = {}) => ({
  year: 2026, period_no: 9, can_close: true,
  hard: [
    { key: "prior_periods_closed", ok: true, detail: "all earlier periods closed" },
    { key: "chain_intact", ok: true, detail: "ledger hash chain intact" },
  ],
  soft: [
    { key: "unreconciled_bank_lines", count: 3, detail: "3 unreconciled bank statement line(s) this month" },
    { key: "open_vendor_bills", count: 0, detail: "0 open vendor bill(s) dated this month" },
    { key: "unclosed_earlier_years", count: 0, detail: "0 earlier fiscal year(s) with P&L not closed" },
  ],
  ...over,
});

describe("accounting periods — readiness, admin-only buttons", () => {
  beforeEach(() => {
    signInAs("ADMIN");
    lib.listPeriods.mockResolvedValue({ items: periods });
    lib.readiness.mockReset();
    lib.closePeriod.mockClear();
  });

  it("in Arabic the readiness lines read from their key: كل الفترات السابقة مغلقة", async () => {
    lib.readiness.mockResolvedValue(readiness());
    await renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.periods.checkClose }));
    expect(await screen.findByText(/كل الفترات السابقة مغلقة/)).toBeInTheDocument();
    expect(screen.getByText(/سلسلة بصمات الدفتر سليمة/)).toBeInTheDocument();
    expect(screen.getByText(/3 سطر كشف بنكي غير مطابق هذا الشهر/)).toBeInTheDocument();
    expect(screen.getByText(/0 فاتورة مورّد مفتوحة بتاريخ هذا الشهر/)).toBeInTheDocument();
    expect(screen.queryByText(/ledger hash chain/)).toBeNull();
  });

  it("Arabic: توجد فترات سابقة ما زالت مفتوحة: 2026-10", async () => {
    lib.readiness.mockResolvedValue(readiness({
      can_close: false,
      hard: [
        { key: "prior_periods_closed", ok: false, detail: "earlier period(s) still open: 2026-10" },
        { key: "chain_intact", ok: false, detail: "ledger hash chain BROKEN" },
      ],
      soft: [{ key: "unclosed_earlier_years", count: 2, detail: "2 earlier fiscal year(s) with P&L not closed: 2024, 2025" }],
    }));
    await renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.periods.checkClose }));
    expect(await screen.findByText(/توجد فترات سابقة ما زالت مفتوحة: 2026-10/)).toBeInTheDocument();
    expect(screen.getByText(/سلسلة بصمات الدفتر مكسورة/)).toBeInTheDocument();
    expect(screen.getByText(/2 سنة مالية سابقة غير مقفلة: 2024, 2025/)).toBeInTheDocument();
  });

  it("reads the English texts and falls back to detail for an unknown key", async () => {
    lib.readiness.mockResolvedValue(readiness({
      soft: [{ key: "something_new", count: 1, detail: "1 new thing" }],
    }));
    await renderPage("en");
    fireEvent.click(screen.getByRole("button", { name: "Check & Close" }));
    expect(await screen.findByText(/All earlier periods are closed/)).toBeInTheDocument();
    expect(screen.getByText(/Ledger fingerprint chain intact/)).toBeInTheDocument();
    expect(screen.getByText(/1 new thing/)).toBeInTheDocument();
  });

  it("after closing a month the next month's readiness is cleared", async () => {
    lib.listPeriods.mockResolvedValue({ items: [
      { id: "p9", year: 2026, period_no: 9, status: "OPEN", closed_at: null },
      { id: "p10", year: 2026, period_no: 10, status: "OPEN", closed_at: null },
    ] });
    lib.readiness.mockResolvedValue(readiness());
    await renderPage("en");
    const checks = screen.getAllByRole("button", { name: "Check & Close" });
    fireEvent.click(checks[0]);
    fireEvent.click(checks[1]);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Close period" })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole("button", { name: "Close period" })[0]);
    await waitFor(() => expect(lib.closePeriod).toHaveBeenCalledWith("p9"));
    await waitFor(() => expect(screen.queryAllByRole("button", { name: "Close period" })).toHaveLength(0));
  });

  it("an accountant sees Check and Preview but no Open period, Close, Reopen or Close year; an admin sees all", async () => {
    lib.readiness.mockResolvedValue(readiness());
    lib.yearPreview.mockResolvedValue({ net_income: "1.00", already_closed: false, lines: [] });
    signInAs("ACCOUNTANT");
    const view = await renderPage("en");
    expect(screen.getByRole("button", { name: "Check & Close" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check & Close" }));
    await screen.findByText(/All earlier periods are closed/);
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await screen.findByText(/Net income/);
    for (const name of ["Open period", "Close period", "Blocked", "Reopen", "Close Year 2026"]) {
      expect(screen.queryByRole("button", { name }), name).toBeNull();
    }
    view.unmount();
    signInAs("ADMIN");
    await renderPage("en");
    expect(screen.getByRole("button", { name: "Open period" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check & Close" }));
    expect(await screen.findByRole("button", { name: "Close period" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("button", { name: "Close Year 2026" })).toBeInTheDocument();
  });
});

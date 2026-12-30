import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import Receivables from "@/app/admin/accounting/receivables/page";
import { ApiError, downloadFile } from "@/lib/api-client";
import { renderWithSwitch } from "@/test/language-shell";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

const lib = vi.hoisted(() => ({ listCustomers: vi.fn(), verify: vi.fn(), aging: vi.fn(), createCustomer: vi.fn(), createReceipt: vi.fn(), listInvoices: vi.fn() }));
vi.mock("@/lib/accounting", () => ({ ar: lib }));
vi.mock("@/lib/api-client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api-client")>()),
  apiFetcher: vi.fn(() => Promise.resolve({ lbp_exchange_rate: "89500.00" })),
  downloadFile: vi.fn(),
}));

// GET /accounting/ar/customers, /verify and /aging: money as decimal strings.
const CUSTOMER = { id: "c1", name: "Rima Haddad", phone: null, currency: "USD", credit_limit: null, open_balance: "400.00" };
const switchLanguage = () => fireEvent.click(screen.getByRole("button", { name: "switch language" }));

beforeEach(() => {
  for (const fn of Object.values(lib)) fn.mockReset();
  lib.listCustomers.mockResolvedValue({ items: [CUSTOMER] });
  lib.verify.mockResolvedValue({ gl_ar_balance: "400.00", subledger_balance: "400.00", matches: true });
  lib.aging.mockResolvedValue({ totals: { "0_30": "400.00", "31_60": "0.00", "61_90": "0.00", "90_plus": "0.00" }, grand_total: "400.00" });
  document.cookie = "mz_lang=; path=/; max-age=0";
  localStorage.clear();
});

async function recordReceipt(dict: typeof en) {
  await screen.findByRole("option", { name: "Rima Haddad" });
  fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "c1" } });
  fireEvent.change(screen.getByPlaceholderText(dict.accounting.receivables.amountPlaceholder), { target: { value: "150" } });
  fireEvent.click(screen.getByRole("button", { name: dict.accounting.receivables.recordBtn }));
}

describe("receivables — a recorded receipt is confirmed in the UI language (NEX-64)", () => {
  // POST /accounting/ar/receipts → { receipt_no, unapplied_amount }
  const RECEIPT = { receipt_no: "RC-2026-000007", unapplied_amount: "25.00" };

  it("Arabic: the sentence is Arabic; the receipt number and the amount keep their own order", async () => {
    lib.createReceipt.mockResolvedValue(RECEIPT);
    renderWithSwitch(<Receivables />, "ar");
    await recordReceipt(ar);
    const said = await screen.findByText(ar.accounting.receivables.receiptRecorded("RC-2026-000007", "25.00"));
    expect(said.textContent).toMatch(/[؀-ۿ]/);
    expect(said.textContent).toContain("⁦RC-2026-000007⁩");
    expect(said.textContent).toContain("⁦25.00⁩");
    expect(said.textContent).not.toMatch(/Receipt|unapplied/);
  });

  it("English keeps its wording, and the confirmation follows a language switch", async () => {
    lib.createReceipt.mockResolvedValue(RECEIPT);
    renderWithSwitch(<Receivables />, "en");
    await recordReceipt(en);
    expect(await screen.findByText("Receipt RC-2026-000007 (unapplied 25.00)")).toBeInTheDocument();
    switchLanguage();
    expect(screen.getByText(ar.accounting.receivables.receiptRecorded("RC-2026-000007", "25.00"))).toBeInTheDocument();
  });
});

describe("receivables — failures follow the UI language (NEX-64)", () => {
  it("a failed load is translated, and retranslates when the language changes", async () => {
    lib.listCustomers.mockRejectedValue(new TypeError("Failed to fetch"));
    renderWithSwitch(<Receivables />, "ar");
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.errors.loadFailed);
    switchLanguage();
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.loadFailed);
  });

  it("a refused receipt shows the server's reason; one with no reason, the translated fallback", async () => {
    lib.createReceipt.mockRejectedValueOnce(new ApiError(400, "Receipt exceeds the open balance")).mockRejectedValueOnce(new ApiError(500, undefined));
    renderWithSwitch(<Receivables />, "ar");
    await recordReceipt(ar);
    expect(await screen.findByRole("alert")).toHaveTextContent("Receipt exceeds the open balance");
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.receivables.recordBtn }));
    expect(await screen.findByText(ar.errors.actionFailed)).toBeInTheDocument();
  });
});

// The tie-out line in the header prints two ledger balances as the API sent
// them. A net credit balance is negative.
describe("receivables — the tie-out balances keep their sign in front", () => {
  it("Arabic: both balances sit in one left-to-right run", async () => {
    lib.verify.mockResolvedValue({ gl_ar_balance: "-45.00", subledger_balance: "-45.00", matches: true });
    renderWithSwitch(<Receivables />, "ar");
    const run = await screen.findByText("-45.00 / -45.00", { selector: "bdi" });
    expect(run).toHaveAttribute("dir", "ltr");
    expect(run.parentElement).toHaveTextContent("✓ -45.00 / -45.00");
  });
});

// The statement PDF is not built yet (the server answers 501 with a reason): the click must show it, not fail silently.
describe("receivables — a refused statement PDF shows the server's reason", () => {
  it("the 501 detail appears in the alert line", async () => {
    vi.mocked(downloadFile).mockRejectedValueOnce(new ApiError(501, "PDF export is not available yet."));
    renderWithSwitch(<Receivables />, "en");
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.click(screen.getByRole("button", { name: en.accounting.common.pdf }));
    expect(await screen.findByRole("alert")).toHaveTextContent("PDF export is not available yet.");
  });
});

const INVOICES = [
  { id: "i1", invoice_no: "INV-2026-000001", customer_id: "c1", invoice_date: "2026-09-01", total: "500.00", amount_paid: "100.00", status: "PARTIAL", currency: "USD" },
  { id: "i2", invoice_no: "INV-2026-000002", customer_id: "c1", invoice_date: "2026-09-03", total: "6712500", amount_paid: "6712500", status: "PAID", currency: "LBP" },
];

describe("receivables — paid into follows the receipt's currency", () => {
  const paidInto = (dict: typeof en) => screen.getByLabelText(dict.accounting.receivables.paidInto) as HTMLSelectElement;
  const pay = async () => {
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "c1" } });
    fireEvent.change(screen.getByPlaceholderText(en.accounting.receivables.amountPlaceholder), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: en.accounting.receivables.recordBtn }));
  };

  it("offers Cash (USD), Cash (LBP) and Bank, and sends CASH for a USD receipt", async () => {
    lib.createReceipt.mockResolvedValue({ receipt_no: "RC-1", unapplied_amount: "0.00" });
    renderWithSwitch(<Receivables />, "en");
    await pay();
    expect(Array.from(paidInto(en).options).map((o) => [o.value, o.textContent])).toEqual([
      ["CASH", "Cash (USD)"], ["CASH_LBP", "Cash (LBP)"], ["BANK", "Bank"],
    ]);
    expect(lib.createReceipt).toHaveBeenCalledWith(expect.objectContaining({ currency: "USD", payment_system_key: "CASH" }));
  });

  it("switching the receipt currency to LBP selects Cash (LBP) and sends CASH_LBP", async () => {
    lib.createReceipt.mockResolvedValue({ receipt_no: "RC-1", unapplied_amount: "0.00" });
    renderWithSwitch(<Receivables />, "en");
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.change(screen.getByDisplayValue("USD"), { target: { value: "LBP" } });
    expect(paidInto(en).value).toBe("CASH_LBP");
    await pay();
    expect(lib.createReceipt).toHaveBeenCalledWith(expect.objectContaining({ currency: "LBP", payment_system_key: "CASH_LBP" }));
    fireEvent.change(screen.getByDisplayValue("LBP"), { target: { value: "USD" } });
    expect(paidInto(en).value).toBe("CASH");
  });

  it("Bank can be chosen and is sent", async () => {
    lib.createReceipt.mockResolvedValue({ receipt_no: "RC-1", unapplied_amount: "0.00" });
    renderWithSwitch(<Receivables />, "ar");
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.change(paidInto(ar), { target: { value: "BANK" } });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "c1" } });
    fireEvent.change(screen.getByPlaceholderText(ar.accounting.receivables.amountPlaceholder), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: ar.accounting.receivables.recordBtn }));
    await screen.findByRole("status");
    expect(lib.createReceipt).toHaveBeenCalledWith(expect.objectContaining({ payment_system_key: "BANK" }));
  });
});

describe("receivables — a customer's invoices", () => {
  beforeEach(() => {
    lib.listInvoices.mockResolvedValue({ items: INVOICES });
    vi.mocked(downloadFile).mockReset();
  });
  async function openInvoices(lang: "en" | "ar") {
    renderWithSwitch(<Receivables />, lang);
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.click(screen.getByRole("button", { name: (lang === "en" ? en : ar).accounting.receivables.invoices }));
    await screen.findByText("INV-2026-000001");
  }

  it("opening a customer's invoices lists them (invoice_no, total, status)", async () => {
    await openInvoices("en");
    expect(lib.listInvoices).toHaveBeenCalledWith("c1");
    const row = within(screen.getByText("INV-2026-000001").closest("tr") as HTMLElement);
    expect(row.getByText("$500.00")).toBeInTheDocument();
    expect(row.getByText("$100.00")).toBeInTheDocument();
    expect(row.getByText("Partly paid")).toBeInTheDocument();
    expect(within(screen.getByText("INV-2026-000002").closest("tr") as HTMLElement).getByText("Paid")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.accounting.receivables.invoices }));
    expect(screen.queryByText("INV-2026-000001")).toBeNull();
  });

  it("each invoice shows its amounts in its own currency", async () => {
    await openInvoices("en");
    const usd = within(screen.getByText("INV-2026-000001").closest("tr") as HTMLElement);
    expect(usd.getByText("$500.00")).toBeInTheDocument();
    const lbp = within(screen.getByText("INV-2026-000002").closest("tr") as HTMLElement);
    expect(lbp.getAllByText("ل.ل 6,712,500")).toHaveLength(2); // total and paid
    expect(lbp.queryByText(/\$/)).toBeNull();
  });

  it("each invoice row's PDF button downloads invoices/{id}/pdf?lang=ar in Arabic, named invoice-{invoice_no}.pdf", async () => {
    await openInvoices("ar");
    expect(screen.getByText(ar.accounting.receivables.invoiceStatus.PARTIAL)).toBeInTheDocument();
    fireEvent.click(within(screen.getByText("INV-2026-000002").closest("tr") as HTMLElement).getByRole("button", { name: ar.accounting.common.pdf }));
    expect(downloadFile).toHaveBeenCalledWith("/accounting/ar/invoices/i2/pdf?lang=ar", "invoice-INV-2026-000002.pdf");
  });

  it("a refused invoice PDF shows the server's detail", async () => {
    vi.mocked(downloadFile).mockRejectedValueOnce(new ApiError(404, "Invoice not found"));
    await openInvoices("en");
    fireEvent.click(within(screen.getByText("INV-2026-000001").closest("tr") as HTMLElement).getByRole("button", { name: "PDF" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invoice not found");
  });
});

describe("receivables — the customer search asks the server (audit #12)", () => {
  it("sends the typed text to listCustomers", async () => {
    renderWithSwitch(<Receivables />, "en");
    await screen.findByRole("option", { name: "Rima Haddad" });
    lib.listCustomers.mockResolvedValue({ items: [] });
    fireEvent.change(screen.getByRole("searchbox", { name: en.common.search }), { target: { value: "rim" } });
    await vi.waitFor(() => expect(lib.listCustomers).toHaveBeenLastCalledWith("rim"), { timeout: 2000 });
    expect(await screen.findByText(en.accounting.receivables.empty)).toBeInTheDocument();
  });
});

describe("receivables — re-audit fixes", () => {
  it("a double click on Record posts one receipt", async () => {
    let resolve!: (v: unknown) => void;
    lib.createReceipt.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderWithSwitch(<Receivables />, "en");
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "c1" } });
    fireEvent.change(screen.getByPlaceholderText(en.accounting.receivables.amountPlaceholder), { target: { value: "150" } });
    const btn = screen.getByRole("button", { name: en.accounting.receivables.recordBtn });
    fireEvent.click(btn); fireEvent.click(btn);
    expect(lib.createReceipt).toHaveBeenCalledTimes(1);
    resolve({ receipt_no: "RC-1", unapplied_amount: "0.00" });
    expect(await screen.findByRole("status")).toBeInTheDocument();
  });

  it("clearing the search lists everyone again; a picked customer the search hides is unpicked", async () => {
    renderWithSwitch(<Receivables />, "en");
    await screen.findByRole("option", { name: "Rima Haddad" });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "c1" } });
    lib.listCustomers.mockResolvedValue({ items: [] });
    const box = screen.getByRole("searchbox", { name: en.common.search });
    fireEvent.change(box, { target: { value: "zz" } });
    await vi.waitFor(() => expect(lib.listCustomers).toHaveBeenLastCalledWith("zz"), { timeout: 2000 });
    await vi.waitFor(() => expect((screen.getAllByRole("combobox")[0] as HTMLSelectElement).value).toBe(""));
    lib.listCustomers.mockResolvedValue({ items: [CUSTOMER] });
    fireEvent.change(box, { target: { value: "" } });
    await vi.waitFor(() => expect(lib.listCustomers).toHaveBeenLastCalledWith(""));
    expect(await screen.findByRole("option", { name: "Rima Haddad" })).toBeInTheDocument();
  });
});

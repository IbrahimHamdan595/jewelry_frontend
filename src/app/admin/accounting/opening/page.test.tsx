import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import OpeningBalances from "@/app/admin/accounting/opening/page";
import { ApiError } from "@/lib/api-client";
import { canAccess } from "@/lib/access";
import { renderWithSwitch } from "@/test/language-shell";
import en from "@/i18n/en";

const lib = vi.hoisted(() => ({ opening: vi.fn(), createInvoice: vi.fn(), customers: vi.fn(), post: vi.fn(), settings: vi.fn(), suppliers: vi.fn() }));
vi.mock("@/lib/accounting", () => ({
  accounting: { opening: lib.opening },
  ar: { createInvoice: lib.createInvoice },
}));
vi.mock("@/lib/api-client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api-client")>()),
  api: { post: lib.post },
  apiFetcher: vi.fn((path: string) =>
    path === "/settings" ? lib.settings() : path.startsWith("/accounting/ar/customers?") ? lib.customers(path) : lib.suppliers(path)),
}));

const o = en.accounting.opening;
const label = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(label(name), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function ready(autoPost = false) {
  lib.settings.mockResolvedValue({ accounting_auto_post_enabled: autoPost });
  renderWithSwitch(<OpeningBalances />, "en");
  await screen.findAllByRole("option", { name: "Gold Souk Ltd" });
  if (!autoPost) await waitFor(() => expect(screen.getAllByRole("combobox")[0]).toBeEnabled());
}
const pickSupplier = () => fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "s1" } });

beforeEach(() => {
  for (const fn of Object.values(lib)) fn.mockReset();
  lib.customers.mockResolvedValue({ items: [{ id: "c1", name: "Rima Haddad", phone: null, currency: "USD", credit_limit: null }], total: 1 });
  lib.post.mockResolvedValue({ id: "p1" });
  lib.suppliers.mockResolvedValue({ items: [{ id: "s1", name: "Gold Souk Ltd" }], total: 1 });
  localStorage.clear();
});

describe("opening balances", () => {
  it("auto-posting on: the notice shows and both forms are disabled", async () => {
    await ready(true);
    expect(screen.getByText(o.autoPostOn)).toBeInTheDocument();
    expect(screen.getAllByRole("combobox")[0]).toBeDisabled();
    expect(label(o.cashOwed)).toBeDisabled();
    expect(label(o.cashUsd)).toBeDisabled();
    expect(screen.getByRole("button", { name: o.postBtn })).toBeDisabled();
  });

  it("auto-posting on: the customer-debt form is disabled", async () => {
    await ready(true);
    expect(screen.getAllByRole("combobox")[1]).toBeDisabled();
    expect(label(o.amountOwed)).toBeDisabled();
  });

  it("a cash-only debt posts payment_mode CASH, items [], total_cash_due '500.00', total_grams_due_by_karat {}", async () => {
    await ready();
    pickSupplier();
    type(o.cashOwed, "500");
    fireEvent.click(screen.getAllByRole("button", { name: o.recordDebt })[0]);
    await waitFor(() => expect(lib.post).toHaveBeenCalled());
    expect(lib.post).toHaveBeenCalledWith("/suppliers/s1/purchases", {
      payment_mode: "CASH", items: [], total_cash_due: "500.00", total_grams_due_by_karat: {},
      cash_paid_at_creation: "0", gold_payments_at_creation: [], notes: "Opening debt",
    });
    expect(await screen.findByRole("link", { name: o.viewSupplier })).toHaveAttribute("href", "/admin/suppliers/s1");
  });

  it("cash and K21 grams post MIXED with total_grams_due_by_karat {K21: '10.000'}", async () => {
    await ready();
    pickSupplier();
    type(o.cashOwed, "500");
    type(o.gramsOwed("K21"), "10");
    type(o.gramsOwed("K18"), "0");
    fireEvent.click(screen.getAllByRole("button", { name: o.recordDebt })[0]);
    await waitFor(() => expect(lib.post).toHaveBeenCalled());
    expect(lib.post.mock.calls[0][1]).toMatchObject({ payment_mode: "MIXED", total_cash_due: "500.00", total_grams_due_by_karat: { K21: "10.000" } });
  });

  it("a grams-only debt posts GOLD with total_cash_due '0' and total_grams_due_by_karat {K24: '50.000'}", async () => {
    await ready();
    pickSupplier();
    type(o.gramsOwed("K24"), "50");
    fireEvent.click(screen.getAllByRole("button", { name: o.recordDebt })[0]);
    await waitFor(() => expect(lib.post).toHaveBeenCalled());
    expect(lib.post.mock.calls[0][1]).toMatchObject({
      payment_mode: "GOLD", total_cash_due: "0", cash_paid_at_creation: "0", total_grams_due_by_karat: { K24: "50.000" },
    });
  });

  it("nothing typed keeps Record debt disabled", async () => {
    await ready();
    pickSupplier();
    expect(screen.getAllByRole("button", { name: o.recordDebt })[0]).toBeDisabled();
  });

  it("the opening sends only non-zero cash lines and the gold rate", async () => {
    lib.opening.mockResolvedValue({ id: "e1", entry_no: "JE-2026-000001" });
    await ready();
    type(o.date, "2026-12-15");
    type(o.cashUsd, "1200.50");
    type(o.bank, "0");
    type(o.customersOwe, "250");
    type(o.goldRate, "92.40");
    click(o.postBtn);
    click(en.accounting.common.post);
    await waitFor(() => expect(lib.opening).toHaveBeenCalled());
    expect(lib.opening).toHaveBeenCalledWith({
      as_of: "2026-12-15",
      cash_lines: [{ system_key: "CASH", amount: "1200.50" }, { system_key: "AR", amount: "250.00" }],
      gold_rate_24k: "92.40",
    });
    expect(await screen.findByText(o.posted("JE-2026-000001"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: o.openJournal })).toHaveAttribute("href", "/admin/accounting/journal");
  });

  it("a 409 shows Opening balances have already been posted (…)", async () => {
    const detail = "Opening balances have already been posted (JE-2026-000001).";
    lib.opening.mockRejectedValue(new ApiError(409, detail));
    await ready();
    type(o.cashUsd, "10");
    click(o.postBtn);
    click(en.accounting.common.post);
    expect(await screen.findByText(detail)).toBeInTheDocument();
  });

  it("a customer debt posts vat_percent '0', one line 'Opening balance' 1 × 250.00, dated the opening date", async () => {
    lib.createInvoice.mockResolvedValue({ invoice_no: "INV-2026-000001", total: "250.00" });
    await ready();
    type(o.date, "2026-12-15");
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "c1" } });
    type(o.amountOwed, "250");
    fireEvent.click(screen.getAllByRole("button", { name: o.recordDebt })[1]);
    await waitFor(() => expect(lib.createInvoice).toHaveBeenCalled());
    expect(lib.createInvoice).toHaveBeenCalledWith({
      customer_id: "c1", invoice_date: "2026-12-15", vat_percent: "0", memo: "Opening balance",
      lines: [{ description: "Opening balance", quantity: 1, unit_price: "250.00" }],
    });
    expect(await screen.findByText("INV-2026-000001")).toBeInTheDocument();
  });

  it("a 422 from the invoice route shows its detail", async () => {
    lib.createInvoice.mockRejectedValue(new ApiError(422, "The customer is inactive."));
    await ready();
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "c1" } });
    type(o.amountOwed, "250");
    fireEvent.click(screen.getAllByRole("button", { name: o.recordDebt })[1]);
    expect(await screen.findByText("The customer is inactive.")).toBeInTheDocument();
  });

  it("two quick clicks on Record debt send one supplier request", async () => {
    lib.post.mockReturnValue(new Promise(() => {}));
    await ready();
    pickSupplier();
    type(o.cashOwed, "500");
    const btn = screen.getAllByRole("button", { name: o.recordDebt })[0];
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(lib.post).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();
  });

  it("two quick clicks on Record debt send one customer invoice", async () => {
    lib.createInvoice.mockReturnValue(new Promise(() => {}));
    await ready();
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "c1" } });
    type(o.amountOwed, "250");
    const btn = screen.getAllByRole("button", { name: o.recordDebt })[1];
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(lib.createInvoice).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();
  });

  it("the customer picker lists USD customers only", async () => {
    lib.customers.mockResolvedValue({ total: 2, items: [
      { id: "c1", name: "Rima Haddad", phone: null, currency: "USD", credit_limit: null },
      { id: "c2", name: "Nabil Khoury", phone: null, currency: "LBP", credit_limit: null },
    ] });
    await ready();
    expect(await screen.findByRole("option", { name: "Rima Haddad" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Nabil Khoury" })).toBeNull();
  });

  it("reads every page of suppliers and lists them by name", async () => {
    // The API sends the newest first, 100 at most.
    const all = Array.from({ length: 101 }, (_, i) => ({ id: `s${i}`, name: i === 100 ? "Gold Souk Ltd" : `Supplier ${String(200 - i)}` }));
    lib.suppliers.mockImplementation(async (path: string) => {
      const q = new URLSearchParams(path.split("?")[1]);
      const [page, size] = [Number(q.get("page")), Number(q.get("page_size"))];
      return { items: all.slice((page - 1) * size, page * size), total: all.length };
    });
    await ready();
    const names = Array.from(screen.getAllByRole("combobox")[0].querySelectorAll("option")).slice(1).map((x) => x.textContent);
    expect(names).toHaveLength(101);
    expect(names.slice(0, 2)).toEqual(["Gold Souk Ltd", "Supplier 101"]);
    expect(lib.suppliers.mock.calls.map(([p]) => p)).toEqual([
      "/suppliers?is_active=true&page_size=100&page=1", "/suppliers?is_active=true&page_size=100&page=2",
    ]);
  });

  it("reads every page of customers, lists them by name and still leaves out the LBP ones", async () => {
    // The API puts those who owe first, 100 at most; the last page holds the LBP customer.
    const all = Array.from({ length: 202 }, (_, i) => ({ id: `c${i}`, name: `Customer ${500 - i}`, phone: null, currency: i === 201 ? "LBP" : "USD", credit_limit: null }));
    lib.customers.mockImplementation(async (path: string) => {
      const q = new URLSearchParams(path.split("?")[1]);
      const [page, size] = [Number(q.get("page")), Number(q.get("page_size"))];
      return { items: all.slice((page - 1) * size, page * size), total: all.length };
    });
    await ready();
    await screen.findByRole("option", { name: "Customer 500" });
    const names = Array.from(screen.getAllByRole("combobox")[1].querySelectorAll("option")).slice(1).map((x) => x.textContent);
    expect(names).toHaveLength(201);
    expect(names.slice(0, 2)).toEqual(["Customer 300", "Customer 301"]);
    expect(names).not.toContain("Customer 299");
    expect(lib.customers).toHaveBeenCalledTimes(3);
  });

  it("a backend that ignores the page parameters is asked once", async () => {
    lib.customers.mockResolvedValue({ items: Array.from({ length: 200 }, (_, i) => ({ id: `c${i}`, name: `Customer ${i}`, phone: null, currency: "USD", credit_limit: null })) });
    await ready();
    expect(await screen.findByRole("option", { name: "Customer 199" })).toBeInTheDocument();
    expect(lib.customers).toHaveBeenCalledTimes(1);
  });

  it("settings failed to load: all three forms stay disabled and the error shows", async () => {
    lib.settings.mockRejectedValue(new ApiError(500, "Settings are unavailable."));
    renderWithSwitch(<OpeningBalances />, "en");
    expect(await screen.findByText("Settings are unavailable.")).toBeInTheDocument();
    await screen.findAllByRole("option", { name: "Gold Souk Ltd" });
    expect(screen.queryByText(o.autoPostOn)).toBeNull();
    for (const cb of screen.getAllByRole("combobox")) expect(cb).toBeDisabled();
    for (const name of [o.cashOwed, o.amountOwed, o.cashUsd, o.goldRate]) expect(label(name)).toBeDisabled();
    expect(screen.getByRole("button", { name: o.postBtn })).toBeDisabled();
  });

  it("settings not answered yet: the forms are disabled and no notice shows", async () => {
    lib.settings.mockReturnValue(new Promise(() => {}));
    renderWithSwitch(<OpeningBalances />, "en");
    await screen.findAllByRole("option", { name: "Gold Souk Ltd" });
    expect(screen.queryByText(o.autoPostOn)).toBeNull();
    for (const cb of screen.getAllByRole("combobox")) expect(cb).toBeDisabled();
    expect(screen.getByRole("button", { name: o.postBtn })).toBeDisabled();
  });

  it("an accountant cannot open the page", () => {
    expect(canAccess("ACCOUNTANT", "/admin/accounting/opening")).toBe(false);
    expect(canAccess("ADMIN", "/admin/accounting/opening")).toBe(true);
    expect(canAccess("ACCOUNTANT", "/admin/accounting/journal")).toBe(true);
  });
});

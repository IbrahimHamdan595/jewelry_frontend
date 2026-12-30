import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import CashierPage from "@/app/pos/cashier/page";
import { ApiError } from "@/lib/api-client";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => "/pos/cashier" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/auth", () => ({ logout: vi.fn(), getStoredUser: () => ({ id: "u-c", email: "c@x.y", name: "سامي", role: "CASHIER", is_active: true }) }));

// SWR by key: the queue (/orders?…) and the selected order (/orders/<id>).
const swr = vi.hoisted(() => ({
  keys: [] as string[],
  opts: [] as unknown[],
  byKey: {} as Record<string, unknown>,
  mutate: vi.fn(),
}));
vi.mock("swr", () => ({
  default: (key: string | null, _f: unknown, opts?: unknown) => {
    if (key) { swr.keys.push(key); swr.opts.push(opts); }
    const data = key ? (key.startsWith("/orders?") ? swr.byKey.list : swr.byKey[key]) : undefined;
    return { data, error: undefined, isLoading: false, isValidating: false, mutate: swr.mutate };
  },
}));
const api = vi.hoisted(() => ({ post: vi.fn<(path: string, body?: unknown) => Promise<unknown>>(() => Promise.resolve({})) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api, apiFetcher: vi.fn() }));

const summary = {
  id: "o1", order_number: "ORD-20260908-007", status: "PENDING", payment_method: null, customer_name: "Rima",
  cashier: { id: "u-s", name: "Maya", email: "m@x.y" }, total_usd: "1484.00", total_lbp: "132818000.00",
  item_count: 2, created_at: "2026-09-08T10:00:00Z", paid_at: null,
};
const line = {
  id: "i1", item_kind: "PRODUCT", product_id: "p1", coin_type_id: null, ounce_type_id: null, quantity: 2,
  product_code: "FN-21K-0001", product_name: "Gold Ring", karat: "K21", weight_grams: "5.250",
  gold_rate_at_sale: "141.66", margin_percent: "15.00", making_charge: "25.00", final_price: "1336.94",
  stone_value_at_sale: null, stone_cost_at_sale: null, refunded_qty: 0, refunded_amount: "0", refunded_at: null,
};
const order = {
  ...summary, cashier_id: "u-s", subtotal: "1336.94", vat_percent: "11.00", vat_amount: "147.06",
  discount_percent: "0.00", discount_amount: "0.00", lbp_exchange_rate: "89500.00",
  voided_at: null, voided_by: null, void_reason: null, paid_by: null, paid_by_user: null, items: [line],
};

const renderPage = (lang: "en" | "ar" = "en") => render(<LanguageProvider initialLang={lang}><CashierPage /></LanguageProvider>);
const lastListKey = () => [...swr.keys].reverse().find((k) => k.startsWith("/orders?"))!;
/** Answer the "are you sure?" popup. */
const confirmWith = (label: string) =>
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: label }));
const openFirst = (lang: typeof en = en) => fireEvent.click(screen.getByRole("button", { name: lang.cashier.openOrder("ORD-20260908-007") }));

describe("cashier desk", () => {
  beforeEach(() => {
    swr.keys = [];
    swr.opts = [];
    swr.byKey = { list: { items: [summary], total: 1, total_revenue: "0", avg_order_value: "0" }, "/orders/o1": order };
    swr.mutate.mockClear();
    nav.push.mockClear();
    api.post.mockReset();
    api.post.mockResolvedValue({});
    window.history.replaceState(null, "", "/pos/cashier");
  });

  it("opens on the pending queue, refreshing itself so new showroom orders appear", () => {
    renderPage();
    const params = new URLSearchParams(lastListKey().split("?")[1]);
    expect(params.get("status")).toBe("PENDING");
    expect(swr.opts.some((o) => (o as { refreshInterval?: number })?.refreshInterval)).toBe(true);
    expect(screen.getByText("ORD-20260908-007")).toBeInTheDocument();
    expect(screen.getByText("$1,484.00")).toBeInTheDocument();
    expect(screen.getByText(en.cashier.selectOrder)).toBeInTheDocument();
  });

  it("filters by status, and All drops the filter", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.cashier.filters.COMPLETED }));
    expect(new URLSearchParams(lastListKey().split("?")[1]).get("status")).toBe("COMPLETED");
    fireEvent.click(screen.getByRole("button", { name: en.cashier.filters.ALL }));
    expect(new URLSearchParams(lastListKey().split("?")[1]).has("status")).toBe(false);
  });

  it("finds an order by what the customer reads out", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(en.cashier.searchLabel), { target: { value: " 007 " } });
    expect(new URLSearchParams(lastListKey().split("?")[1]).get("search")).toBe("007");
  });

  it("collects payment in the chosen method, then goes to the receipt to print", async () => {
    renderPage();
    openFirst();
    expect(screen.getByText("Gold Ring")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.checkout.paymentMethods.CARD }));
    fireEvent.click(screen.getByRole("button", { name: en.cashier.collect("$1,484.00") }));
    // Asked first, naming the amount, the method, the order and the customer.
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: en.confirm.collectTitle }))
      .toHaveTextContent(en.confirm.collectMessage("$1,484.00", "CARD", "ORD-20260908-007", "Rima"));
    confirmWith(en.confirm.collectConfirm);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/orders/o1/pay", { payment_method: "CARD" }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/pos/receipt/o1"));
  });

  it("saying no to the popup changes nothing", () => {
    renderPage();
    openFirst();
    fireEvent.click(screen.getByRole("button", { name: en.cashier.collect("$1,484.00") }));
    confirmWith(en.confirm.keep);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: en.cashier.cancelOrder }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("cash is the default method", async () => {
    renderPage();
    openFirst();
    fireEvent.click(screen.getByRole("button", { name: en.cashier.collect("$1,484.00") }));
    confirmWith(en.confirm.collectConfirm);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/orders/o1/pay", { payment_method: "CASH" }));
  });

  it("a refused payment says why and stays on the order", async () => {
    api.post.mockRejectedValue(new ApiError(409, "Only pending orders can be paid (this one is CANCELLED)"));
    renderPage();
    openFirst();
    fireEvent.click(screen.getByRole("button", { name: en.cashier.collect("$1,484.00") }));
    confirmWith(en.confirm.collectConfirm);
    expect(await screen.findByRole("alert")).toHaveTextContent("Only pending orders can be paid");
    expect(nav.push).not.toHaveBeenCalled();
    expect(swr.mutate).toHaveBeenCalled();      // re-read: someone else may have closed it
  });

  it.each([["en", en], ["ar", ar]] as const)("a refusal the desk knows is worded in the interface language (%s)", async (lang, dict) => {
    api.post.mockRejectedValue(new ApiError(409, "This order was priced on 2026-12-29 and gold has moved since. Cancel it and ring it again at today's price."));
    renderPage(lang);
    openFirst(dict as unknown as typeof en);
    fireEvent.click(screen.getByRole("button", { name: dict.cashier.collect("$1,484.00") }));
    confirmWith(dict.confirm.collectConfirm);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(dict.cashier.pricedOnOldDay("2026-12-29"));
    expect(alert).toHaveTextContent("2026-12-29");
    if (lang === "ar") expect(alert.textContent).not.toMatch(/[A-Za-z]/);
  });

  it("cancelling needs a reason, then sends it", async () => {
    renderPage();
    openFirst();
    fireEvent.click(screen.getByRole("button", { name: en.cashier.cancelOrder }));
    expect(screen.getByRole("alertdialog", { name: en.confirm.cancelTitle }))
      .toHaveTextContent(en.confirm.cancelMessage("ORD-20260908-007"));
    confirmWith(en.confirm.cancelConfirm);
    expect(screen.getByRole("alert")).toHaveTextContent(en.cashier.cancelReasonRequired);
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(en.cashier.cancelReason), { target: { value: "customer left" } });
    confirmWith(en.confirm.cancelConfirm);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/orders/o1/cancel", { reason: "customer left" }));
  });

  it("a paid order offers its receipt again, and nothing to collect or cancel", () => {
    swr.byKey["/orders/o1"] = {
      ...order, status: "COMPLETED", payment_method: "CASH", paid_at: "2026-09-08T10:05:00Z",
      paid_by: "u-c", paid_by_user: { id: "u-c", name: "Sami", email: "s@x.y" },
    };
    renderPage();
    openFirst();
    expect(screen.getByRole("link", { name: en.cashier.printReceipt })).toHaveAttribute("href", "/pos/receipt/o1");
    expect(screen.queryByRole("button", { name: /^COLLECT/ })).toBeNull();
    expect(screen.queryByRole("button", { name: en.cashier.cancelOrder })).toBeNull();
    expect(screen.getByText(/^Paid · \u2068Sami\u2069 · /)).toBeInTheDocument();
  });

  it("a cancelled order shows why and has no receipt", () => {
    swr.byKey["/orders/o1"] = { ...order, status: "CANCELLED", void_reason: "changed mind" };
    renderPage();
    openFirst();
    expect(screen.getByText(en.cashier.cancelledBy("changed mind"))).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: en.cashier.printReceipt })).toBeNull();
  });

  it("?order=<id> from the POS opens that order straight away", () => {
    window.history.replaceState(null, "", "/pos/cashier?order=o1");
    renderPage();
    expect(screen.getByRole("button", { name: en.cashier.collect("$1,484.00") })).toBeInTheDocument();
  });

  it("an Arabic customer name is isolated, so the English line around it keeps its order", () => {
    swr.byKey = {
      list: { items: [{ ...summary, customer_name: "محمد العامل" }], total: 1 },
      "/orders/o1": { ...order, customer_name: "محمد العامل", customer: { id: "c1", name: "محمد العامل", phone: "03 123 456", email: null } },
    };
    renderPage();
    openFirst();
    const names = screen.getAllByText("محمد العامل");
    expect(names).toHaveLength(2);
    for (const name of names) expect(name.tagName).toBe("BDI");
    expect(names[0].parentElement).toHaveTextContent("محمد العامل · 2 items");
  });

  it("an Arabic staff name is isolated in the English \"Created by\" and \"Paid\" lines", () => {
    const staff = { id: "u-s", name: "سامي", email: "s@x.y" };
    swr.byKey["/orders/o1"] = { ...order, status: "COMPLETED", cashier: staff, paid_at: "2026-09-08T10:05:00Z", paid_by_user: staff };
    renderPage();
    openFirst();
    expect(screen.getByText(/^Created by \u2068سامي\u2069 · /)).toBeInTheDocument();
    expect(screen.getByText(/^Paid · \u2068سامي\u2069 · /)).toBeInTheDocument();
  });

  it("the desk uses the dark badge", () => {
    renderPage();
    expect(screen.getByText(en.orders.status.PENDING, { selector: "span" })).toHaveClass("text-sky-300");
  });

  it.each([
    ["ar", "خاتم ذهب", "خاتم ذهب"],
    ["ar", null, "Gold Ring"],
    ["en", "خاتم ذهب", "Gold Ring"],
  ] as const)("names the piece in the interface language when it has such a name (%s, %s)", (lang, product_name_ar, shown) => {
    swr.byKey["/orders/o1"] = { ...order, items: [{ ...line, product_name_ar }] };
    renderPage(lang);
    openFirst((lang === "ar" ? ar : en) as typeof en);
    expect(within(screen.getByRole("main")).getByText(shown)).toBeInTheDocument();
  });

  it("an empty queue says so", () => {
    swr.byKey.list = { items: [], total: 0, total_revenue: "0", avg_order_value: "0" };
    renderPage();
    expect(screen.getByText(en.cashier.emptyPending)).toBeInTheDocument();
  });

  it("Arabic: the desk and the order are in Arabic", () => {
    renderPage("ar");
    openFirst(ar as unknown as typeof en);
    for (const text of [ar.cashier.filters.PENDING, ar.cashier.cancelOrder, ar.checkout.paymentMethod, ar.common.total]) {
      expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
    }
    expect(screen.getByRole("button", { name: ar.cashier.collect("$1,484.00") })).toBeInTheDocument();
  });

  it.each([["en", en, "5.25g"], ["ar", ar, "5.25غ"]] as const)("weights carry the unit of the interface language (%s)", (lang, dict, weight) => {
    renderPage(lang);
    openFirst(dict as unknown as typeof en);
    expect(screen.getByText("Gold Ring").nextElementSibling).toHaveTextContent(`FN-21K-0001 · K21 · ${weight}`);
  });
});

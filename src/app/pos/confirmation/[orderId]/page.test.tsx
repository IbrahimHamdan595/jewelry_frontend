import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import ConfirmationPage from "@/app/pos/confirmation/[orderId]/page";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";
import type { Role } from "@/types/api";

vi.mock("next/navigation", () => ({ useParams: () => ({ orderId: "o1" }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const swr = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("swr", () => ({ default: () => ({ data: swr.data, error: undefined, isLoading: false, isValidating: false, mutate: vi.fn() }) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn() }));

// OrderOut as POST /orders returns it (app/schemas/order.py): PENDING, no
// payment method yet; decimals are strings, the number is ORD-YYYYMMDD-NNN.
const line = {
  item_kind: "PRODUCT", product_id: "p1", coin_type_id: null, ounce_type_id: null, quantity: 1, product_code: "FN-21K-0001",
  product_name: "Gold Ring", karat: "K21", weight_grams: "5.250", gold_rate_at_sale: "141.66", margin_percent: "15.00",
  making_charge: "25.00", final_price: "668.47", stone_value_at_sale: null, stone_cost_at_sale: null,
  refunded_qty: 0, refunded_amount: "0", refunded_at: null,
};
const order = {
  id: "o1", order_number: "ORD-20260908-001", status: "PENDING", payment_method: null, customer_name: "Rima",
  cashier_id: "u1", cashier: { id: "u1", name: "Maya", email: "maya@fawazelnamel.com" },
  subtotal: "1336.94", vat_percent: "11.00", vat_amount: "147.06", discount_percent: "0.00", discount_amount: "0.00",
  total_usd: "1484.00", total_lbp: "132818000.00", lbp_exchange_rate: "89500.00",
  voided_at: null, voided_by: null, void_reason: null, paid_at: null, paid_by: null, paid_by_user: null,
  created_at: "2026-09-08T10:00:00Z",
  items: [{ id: "i1", ...line }, { id: "i2", ...line }],
};

function signIn(role: Role) {
  sessionStorage.setItem("mz_user", JSON.stringify({ id: "u1", email: "m@x", name: "Maya", role, is_active: true }));
}
const renderPage = (lang: "en" | "ar") => render(<LanguageProvider initialLang={lang}><ConfirmationPage /></LanguageProvider>);

// Everything a user can read or hear: text nodes plus placeholder / title / aria-label / alt.
function uiStrings(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (walker.currentNode.parentElement?.tagName !== "STYLE") out.push(walker.currentNode.textContent ?? "");
  root.querySelectorAll("*").forEach((el) => ["placeholder", "title", "aria-label", "alt"].forEach((a) => out.push(el.getAttribute(a) ?? "")));
  return out;
}
/** Latin words still on screen once the data the server sent is set aside. */
const englishLeft = (root: HTMLElement, keep: RegExp) =>
  uiStrings(root).map((s) => s.replace(keep, "")).filter((s) => /[A-Za-z]{2,}/.test(s));
// The order number and the two people's names are data.
const DATA = /ORD-20260908-001|Rima|Maya/g;

describe("order-created screen (pending → pay at the cashier)", () => {
  beforeEach(() => {
    swr.data = order;
    signIn("SALES");
  });

  it("Arabic: headline, the instruction to pay at the cashier, summary — no English left", () => {
    const { container } = renderPage("ar");
    const c = ar.checkout;
    expect(screen.getByRole("heading", { name: c.orderCreated })).toBeInTheDocument();
    expect(screen.getByText(c.thankYou("Rima"))).toBeInTheDocument();
    expect(screen.getByText(c.payAtCashier)).toBeInTheDocument();
    expect(screen.getByText(c.orderNumber)).toBeInTheDocument();
    expect(screen.getByText(c.items).nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText(c.createdBy).nextElementSibling).toHaveTextContent("Maya");
    expect(screen.getByText(ar.orders.status.PENDING)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: c.newOrder })).toHaveAttribute("href", "/pos");
    expect(screen.getByText(c.returningToPos)).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it("an unpaid order offers no receipt and names no payment method", () => {
    renderPage("en");
    expect(screen.queryByRole("link", { name: en.receipt.printReceipt })).toBeNull();
    expect(document.querySelector('a[href^="/pos/receipt/"]')).toBeNull();
    expect(screen.queryByText(en.checkout.payment)).toBeNull();
  });

  it("the order number keeps its bidi isolation and the amounts are untouched", () => {
    const { container } = renderPage("ar");
    expect(container.querySelector('bdi[dir="ltr"]')).toHaveTextContent("ORD-20260908-001");
    expect(screen.getByText("$1,484.00")).toBeInTheDocument();
    expect(screen.getByText("ل.ل 132,818,000")).toBeInTheDocument();
  });

  it("showroom staff are not offered to collect; a cashier who built the order is", async () => {
    renderPage("en");
    expect(screen.queryByRole("link", { name: en.checkout.collectNow })).toBeNull();
  });

  it.each(["CASHIER", "ADMIN"] as const)("%s can go straight to collecting this order", async (role) => {
    signIn(role);
    renderPage("en");
    expect(await screen.findByRole("link", { name: en.checkout.collectNow })).toHaveAttribute("href", "/pos/cashier?order=o1");
  });

  it("a walk-in order has no thank-you line", () => {
    swr.data = { ...order, customer_name: null };
    const view = renderPage("ar");
    expect(view.container).not.toHaveTextContent("شكراً");
    expect(englishLeft(view.container, DATA)).toEqual([]);
  });

  it("English wording", () => {
    renderPage("en");
    for (const text of ["ORDER CREATED", "Thank you, Rima", "Please pay at the cashier, quoting this order number.", "Order number", "Items", "Created by", "+ New Order", "Returning to POS in 30 seconds…"]) {
      expect(screen.getByText(text), text).toBeInTheDocument();
    }
  });
});

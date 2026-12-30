import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CheckoutPanel } from "@/components/pos/CheckoutPanel";
import { CartProvider, type CartItem } from "@/hooks/useCart";
import { CART_STORAGE_KEY } from "@/lib/cart-storage";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";
import type { CustomerDraft } from "@/components/pos/CustomerFields";

// The phone lookup for returning customers: nobody known in these tests.
const api = vi.hoisted(() => ({ get: vi.fn(() => Promise.resolve([])) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api }));

/** A customer with what an order needs: a name and a phone. */
const READY: CustomerDraft = { name: "Rima", phone: "03 123 456", email: "", notes: "", match: null };

// Cart lines as the till builds them from GET /products/lookup/{code} and the
// coin price endpoint: codes in the backend's FN-… format, karat as the enum value.
const ring: CartItem = {
  cartId: "r1", kind: "PRODUCT", productId: "p1", code: "FN-21K-0001", nameEn: "Ring", karat: "K21",
  weightGrams: 5, quantity: 2, goldRate24k: 141.66, unitPrice: 700, finalPrice: 1400, available: 2,
};
const coin: CartItem = {
  cartId: "c1", kind: "COIN", coinTypeId: "ct1", code: "FN-COIN-21K-0001", nameEn: "Lira", karat: "K21",
  weightGrams: 8, quantity: 1, goldRate24k: 141.66, unitPrice: 1000, finalPrice: 1000,
};

function seedCart(items: CartItem[], discountPercent = 0) {
  sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items, discountPercent }));
}

function renderPanel(lang: "en" | "ar", props: Partial<React.ComponentProps<typeof CheckoutPanel>> = {}) {
  const onCheckout = vi.fn();
  const onCustomerChange = vi.fn();
  const view = render(
    <LanguageProvider initialLang={lang}>
      <CartProvider vatPercent={11} maxDiscountPercent={10}>
        <CheckoutPanel customer={READY} onCustomerChange={onCustomerChange} onCheckout={onCheckout} checkingOut={false} {...props} />
      </CartProvider>
    </LanguageProvider>,
  );
  return { ...view, onCheckout, onCustomerChange };
}

// Everything a user can read or hear: text nodes plus placeholder / title / aria-label / alt.
function uiStrings(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (walker.currentNode.parentElement?.tagName !== "STYLE") out.push(walker.currentNode.textContent ?? "");
  root.querySelectorAll("*").forEach((el) => ["placeholder", "title", "aria-label", "alt"].forEach((a) => out.push(el.getAttribute(a) ?? "")));
  return out;
}
/** Latin words still on screen once data and the codes that stay Latin by design are set aside. */
const englishLeft = (root: HTMLElement, keep: RegExp) =>
  uiStrings(root).map((s) => s.replace(keep, "")).filter((s) => /[A-Za-z]{2,}/.test(s));
// Karat codes, plus the product names and codes the fixtures supply as data.
const DATA = /\b(FN-21K-0001|FN-COIN-21K-0001|K?\d\dK?|Ring|Lira|Rima)\b/g;

describe("CheckoutPanel — labels and i18n (NEX-64)", () => {
  beforeEach(() => sessionStorage.clear());

  it("customer and discount are reachable by their labels, and a label click reaches the field", () => {
    seedCart([ring]);
    const { onCustomerChange } = renderPanel("en");
    const c = en.checkout;

    // Name and phone (required), email and notes (optional), each named.
    const name = screen.getByLabelText(c.customerName);
    expect((screen.getByText(c.customerName).closest("label") as HTMLLabelElement).control).toBe(name);
    expect(name).toHaveAttribute("aria-required", "true");
    expect(screen.getByLabelText(c.customerPhone)).toHaveAttribute("type", "tel");
    expect(screen.getByLabelText(c.customerEmail)).toHaveAttribute("type", "email");
    expect(screen.getByLabelText(c.customerNotes)).toHaveAttribute("placeholder", c.customerNotesPlaceholder);
    fireEvent.change(name, { target: { value: "Rima Haddad" } });
    expect(onCustomerChange).toHaveBeenCalledWith(expect.objectContaining({ name: "Rima Haddad", phone: "03 123 456" }));

    const discount = screen.getByLabelText(c.discountPctMax(10));
    expect(discount).toHaveAttribute("type", "number");
    expect((screen.getByText(c.discountPctMax(10)).closest("label") as HTMLLabelElement).control).toBe(discount);
  });

  it.each([
    ["no name", { ...READY, name: "  " }],
    ["no phone", { ...READY, phone: "" }],
    ["a phone too short to call", { ...READY, phone: "03-12" }],
  ])("with %s the order cannot be created, and the till says why", (_case, customer) => {
    seedCart([ring]);
    renderPanel("en", { customer });
    expect(screen.getByText(en.checkout.customerRequired)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^CREATE ORDER · / })).toBeDisabled();
  });

  it("a returning customer found by phone can be picked, filling in what the shop knows", async () => {
    seedCart([ring]);
    api.get.mockResolvedValueOnce([{ id: "cu1", name: "Rima Haddad", phone: "03 123 456", email: "rima@x.y", paid_orders: 3 }] as never);
    const { onCustomerChange } = renderPanel("en", { customer: { ...READY, name: "" } });
    fireEvent.click(await screen.findByRole("button", { name: en.checkout.useCustomer("Rima Haddad") }, { timeout: 2000 }));
    expect(api.get).toHaveBeenCalledWith("/customers/lookup?phone=03123456");
    expect(onCustomerChange).toHaveBeenCalledWith(expect.objectContaining({
      name: "Rima Haddad", email: "rima@x.y", match: expect.objectContaining({ id: "cu1", paid_orders: 3 }),
    }));
  });

  it("offers no payment method: the order is created pending and the cashier records how it was paid", () => {
    seedCart([ring]);
    renderPanel("en");
    expect(screen.queryByRole("group", { name: en.checkout.paymentMethod })).toBeNull();
    for (const method of ["CASH", "CARD", "MIXED"]) expect(screen.queryByRole("button", { name: method })).toBeNull();
    expect(screen.getByRole("button", { name: /^CREATE ORDER · / })).toBeEnabled();
  });

  it("an empty cart in Arabic has no English left", () => {
    const { container } = renderPanel("ar");
    const c = ar.checkout;
    for (const text of [c.currentSale, c.noItems, c.scanToBegin, c.itemsAppearHere]) expect(screen.getByText(text), text).toBeInTheDocument();
    expect(screen.getByRole("button", { name: c.addItemsToCheckout })).toBeDisabled();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it("a full cart in Arabic: labels, totals, steppers — no English left", () => {
    seedCart([ring, coin], 5);
    const { container } = renderPanel("ar");
    const c = ar.checkout;

    expect(screen.getByText(c.itemCount(2))).toBeInTheDocument();
    expect(screen.getByLabelText(c.customerName)).toHaveAttribute("placeholder", `${c.customerName} *`);
    expect(screen.getByLabelText(c.customerPhone)).toHaveAttribute("placeholder", `${c.customerPhone} *`);
    expect(screen.getByLabelText(c.discountPctMax(10))).toBeInTheDocument();

    for (const text of [ar.common.subtotal, c.vatLine(11), c.discountLine(5), ar.common.total, c.itemKinds.COIN]) {
      expect(screen.getByText(text), text).toBeInTheDocument();
    }
    // Icon-only cart buttons are announced in Arabic and say which line they act on;
    // the stock cap explains itself in Arabic.
    for (const name of ["Ring", "Lira"]) {
      expect(screen.getByRole("button", { name: c.removeItem(name) })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: c.decreaseQty(name) })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: c.increaseQty(name) })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: c.increaseQty("Ring") })).toHaveAttribute("title", c.onlyInStock(2));

    // The code / weight / rate run is isolated left-to-right; the per-piece note beside it is Arabic.
    const runs = Array.from(container.querySelectorAll('bdi[dir="ltr"]')).map((el) => el.textContent);
    expect(runs).toEqual(["FN-21K-0001 · 5g @ $141.66/g", "FN-COIN-21K-0001 · 8g @ $141.66/g"]);
    expect(screen.getByText(`· ${c.perEach("$700.00")}`)).toBeInTheDocument();

    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it("the same scan does find English on the English panel", () => {
    seedCart([ring, coin]);
    const { container } = renderPanel("en");
    expect(englishLeft(container, DATA)).not.toEqual([]);
    expect(screen.getByText("Current Sale")).toBeInTheDocument();
    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(screen.getByText("COIN")).toBeInTheDocument();
    expect(screen.getByText("· $700.00/ea")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Ring" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Increase quantity of Lira" })).toBeInTheDocument();
  });
});

describe("CheckoutPanel — the money is untouched", () => {
  beforeEach(() => sessionStorage.clear());

  // 1400 + 1000 = 2400; VAT 11% = 264; discount is 5% of the pre-VAT subtotal = 120; total 2544
  it.each(["en", "ar"] as const)("shows the same subtotal, VAT, discount and total (%s)", (lang) => {
    seedCart([ring, coin], 5);
    const { onCheckout } = renderPanel(lang);
    const c = (lang === "ar" ? ar : en).checkout;
    const common = (lang === "ar" ? ar : en).common;
    const amountNextTo = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

    expect(amountNextTo(common.subtotal)).toBe("$2,400.00");
    expect(amountNextTo(c.vatLine(11))).toBe("$264.00");
    expect(amountNextTo(c.discountLine(5))).toBe("−$120.00");
    expect(amountNextTo(common.total)).toBe("$2,544.00");

    const button = screen.getByRole("button", { name: c.checkoutTotal("$2,544.00") });
    fireEvent.click(button);
    expect(onCheckout).toHaveBeenCalledTimes(1);
  });


  it("says it is processing, in the current language, and blocks a second submit", () => {
    seedCart([ring]);
    renderPanel("ar", { checkingOut: true });
    expect(screen.getByRole("button", { name: ar.checkout.processing })).toBeDisabled();
  });
});

// NEX-54: a tab running the previous build while the backend switches to decimal
// strings can leave a rate in the stored cart as the string the API sent. The
// reload onto this build must read that cart, not crash on it.
describe("CheckoutPanel — a stored cart from before the rate was normalised (NEX-54)", () => {
  beforeEach(() => sessionStorage.clear());

  const stored = (items: unknown[]) =>
    sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items, discountPercent: 0 }));

  it("a rate stored as a decimal string renders the same line and totals as a number", () => {
    seedCart([ring]);
    const numeric = renderPanel("en");
    const expected = numeric.container.innerHTML;
    numeric.unmount();

    stored([{ ...ring, goldRate24k: "141.66" }]);
    const { container } = renderPanel("en");
    expect(container.innerHTML).toBe(expected);
    expect(screen.getByText("FN-21K-0001 · 5g @ $141.66/g")).toBeInTheDocument();
    // …and it is a number again in the cart from here on.
    const [line] = JSON.parse(sessionStorage.getItem(CART_STORAGE_KEY) ?? "{}").items;
    expect(line.goldRate24k).toBe(141.66);
  });

  it.each([
    ["a price that cannot be read", { ...ring, unitPrice: "n/a", finalPrice: "n/a" }],
    ["a missing price", { ...ring, finalPrice: null }],
    ["a rate that cannot be read", { ...ring, goldRate24k: "n/a" }],
  ])("a stored line with %s is not trusted: the till starts empty rather than show a NaN or zero-priced line", (_name, line) => {
    stored([coin, line]);
    const { container } = renderPanel("en");
    expect(screen.getByText(en.checkout.noItems)).toBeInTheDocument();
    expect(screen.queryByText("Ring")).toBeNull();
    expect(container).not.toHaveTextContent("NaN");
    expect(sessionStorage.getItem(CART_STORAGE_KEY)).toBeNull();
  });
});

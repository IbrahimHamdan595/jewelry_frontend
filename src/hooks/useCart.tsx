"use client";
import { createContext, useContext, useState, useCallback, useMemo, useEffect, ReactNode } from "react";
import type { Karat, OrderItemKind } from "@/types/api";
import { readStoredCart, writeStoredCart, clearStoredCart } from "@/lib/cart-storage";
import { round2 } from "@/lib/utils";


export interface CartItem {
  /** Unique cart-row ID (allows same SKU added multiple times) */
  cartId: string;
  kind: OrderItemKind;
  /** Set when kind === "PRODUCT" */
  productId?: string;
  /** Set when kind === "COIN" */
  coinTypeId?: string;
  /** Set when kind === "OUNCE" */
  ounceTypeId?: string;
  code: string;
  nameEn: string;
  karat: Karat;
  weightGrams: number;
  /** Units in the cart (capped 100 server-side; products also capped by stock) */
  quantity: number;
  goldRate24k: number;
  /** Per-unit price (one piece / one coin / one ounce) */
  unitPrice: number;
  /** unitPrice × quantity */
  finalPrice: number;
  /** Max sellable units (PRODUCT: on_hand_qty). Undefined ⇒ fall back to the 100 cap. */
  available?: number;
  /** Presentation-only thumbnail (product hero photo / unit photo_url). Not sent in the order POST. */
  imageUrl?: string;
}

const HARD_QTY_CAP = 100; // mirrors COIN_OUNCE_QTY_CAP server-side

interface CartState {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  updateQuantity: (cartId: string, quantity: number) => void;
  repriceItem: (cartId: string, price: Pick<CartItem, "goldRate24k" | "unitPrice">) => void;
  removeItem: (cartId: string) => void;
  clear: () => void;
  vatPercent: number;
  // Phase 2 — order-level discount
  maxDiscountPercent: number;
  discountPercent: number;
  setDiscountPercent: (p: number) => void;
  subtotal: number;
  vat: number;
  discountAmount: number;
  total: number;
}

/** The line at another unit price and rate; its quantity stays. */
const repriced = (line: CartItem, { goldRate24k, unitPrice }: Pick<CartItem, "goldRate24k" | "unitPrice">): CartItem => ({
  ...line, goldRate24k, unitPrice, finalPrice: Math.round(unitPrice * line.quantity * 100) / 100,
});

const CartContext = createContext<CartState | null>(null);

export function CartProvider({
  children,
  vatPercent = 11,
  maxDiscountPercent = 0,
}: {
  children: ReactNode;
  vatPercent?: number;
  maxDiscountPercent?: number;
}) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [discountPercentRaw, setDiscountPercentRaw] = useState(0);

  // Rehydrate after mount (not in the initial state) so server and client
  // render the same empty cart and hydration does not mismatch. The flag stops
  // the persist effect from overwriting storage with that empty cart first.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const stored = readStoredCart();
    if (stored) {
      setItems(stored.items);
      setDiscountPercentRaw(stored.discountPercent);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (items.length === 0 && discountPercentRaw === 0) {
      clearStoredCart();
      return;
    }
    writeStoredCart({ items, discountPercent: discountPercentRaw });
  }, [hydrated, items, discountPercentRaw]);

  const capFor = (item: CartItem) =>
    item.available != null ? Math.min(item.available, HARD_QTY_CAP) : HARD_QTY_CAP;

  // Adding a PRODUCT that's already in the cart bumps its quantity (one scan =
  // one more unit) instead of creating a duplicate row — so selling 12 doesn't
  // mean 12 lines. COIN/OUNCE keep their own rows (added via the dialog).
  // When the gold rate moved since the line was scanned, the rescan brings the
  // line to the new price instead: that is what checkout asked the cashier to do.
  const addItem = useCallback((item: CartItem) => {
    setItems((prev) => {
      if (item.kind === "PRODUCT" && item.productId) {
        const existing = prev.find((i) => i.kind === "PRODUCT" && i.productId === item.productId);
        if (existing && existing.goldRate24k !== item.goldRate24k) {
          return prev.map((i) => (i.cartId === existing.cartId ? repriced(i, item) : i));
        }
        if (existing) {
          const cap = capFor(existing);
          const nextQty = Math.min(existing.quantity + item.quantity, cap);
          return prev.map((i) =>
            i.cartId === existing.cartId
              ? { ...i, quantity: nextQty, finalPrice: Math.round(i.unitPrice * nextQty * 100) / 100 }
              : i,
          );
        }
      }
      return [...prev, item];
    });
  }, []);

  const updateQuantity = useCallback((cartId: string, quantity: number) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.cartId !== cartId) return i;
        const qty = Math.max(1, Math.min(capFor(i), Math.floor(quantity) || 1));
        return { ...i, quantity: qty, finalPrice: Math.round(i.unitPrice * qty * 100) / 100 };
      }),
    );
  }, []);

  const repriceItem = useCallback<CartState["repriceItem"]>(
    (cartId, price) => setItems((prev) => prev.map((i) => (i.cartId === cartId ? repriced(i, price) : i))),
    [],
  );

  const removeItem = useCallback(
    (cartId: string) => setItems((prev) => prev.filter((i) => i.cartId !== cartId)),
    [],
  );
  const clear = useCallback(() => {
    setItems([]);
    setDiscountPercentRaw(0);
    clearStoredCart();
  }, []);

  // Clamp the discount to [0, maxDiscountPercent] — the server enforces the same
  // cap (422), this just keeps the UI honest.
  const setDiscountPercent = useCallback(
    // two decimals, as the backend takes it (1.255 would be a 422 at checkout)
    (p: number) => setDiscountPercentRaw(Math.max(0, Math.min(maxDiscountPercent, isNaN(p) ? 0 : round2(p, "up")))),
    [maxDiscountPercent],
  );
  const discountPercent = Math.max(0, Math.min(maxDiscountPercent, discountPercentRaw));

  const subtotal = useMemo(() => items.reduce((s, i) => s + i.finalPrice, 0), [items]);
  const vat = useMemo(
    () => round2((subtotal * vatPercent) / 100, "even"),
    [subtotal, vatPercent],
  );
  // VAT is charged on the pre-discount subtotal; the discount is then subtracted
  // from the grand total (mirrors backend create_order).
  const discountAmount = useMemo(
    () => round2((subtotal * discountPercent) / 100, "even"),
    [subtotal, discountPercent],
  );
  const total = useMemo(() => subtotal + vat - discountAmount, [subtotal, vat, discountAmount]);

  return (
    <CartContext.Provider
      value={{
        items, addItem, updateQuantity, repriceItem, removeItem, clear,
        vatPercent, maxDiscountPercent, discountPercent, setDiscountPercent,
        subtotal, vat, discountAmount, total,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}

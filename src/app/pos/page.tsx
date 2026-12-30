"use client";
import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { mutate } from "swr";
import { LogOut, Coins, Layers } from "lucide-react";
import { useCart, type CartItem } from "@/hooks/useCart";
import { useScanner } from "@/hooks/useScanner";
import { useGoldRate } from "@/hooks/useGoldRate";
import { ScanPanel, type ScanErrorReason } from "@/components/pos/ScanPanel";
import { CheckoutPanel } from "@/components/pos/CheckoutPanel";
import { GoldRateCard } from "@/components/shared/GoldRateCard";
import { PosModeTabs } from "@/components/pos/PosModeTabs";
import { AddUnitDialog } from "@/components/pos/AddUnitDialog";
import { CheckoutConfirmDialog } from "@/components/pos/CheckoutConfirmDialog";
import { EMPTY_CUSTOMER, customerReady, type CustomerDraft } from "@/components/pos/CustomerFields";
import { LanguageSwitcher } from "@/components/shared/LanguageSwitcher";
import { TodayInBeirut } from "@/components/shared/TodayInBeirut";
import { api, errorStatus } from "@/lib/api-client";
import { refusalMessage } from "@/lib/refusals";
import { logout, getStoredUser } from "@/lib/auth";
import { useLang } from "@/context/LanguageContext";
import { cn, toFiniteNumber } from "@/lib/utils";
import type { OrderItemKind, ProductLookup, StaleRateAck, UnitPrice } from "@/types/api";

/** Where today's price of a cart line is read. */
function pricePath(i: CartItem): string {
  if (i.kind === "COIN") return `/coins/${i.coinTypeId}/price`;
  if (i.kind === "OUNCE") return `/ounces/${i.ounceTypeId}/price`;
  return `/products/lookup/${i.code}`;
}

export default function POSPage() {
  const router = useRouter();
  const { t, isRTL } = useLang();
  const [user, setUser] = useState<ReturnType<typeof getStoredUser>>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setUser(getStoredUser());
    setMounted(true);
  }, []);

  const {
    items, addItem, repriceItem, clear, discountPercent,
    subtotal, vat, total, vatPercent, discountAmount,
  } = useCart();
  // Only the re-fetch is needed here — the confirm dialog owns the guard state
  // that gates the button. Both read the same SWR key, so refreshing from this
  // side flows straight through to the dialog's `required` / `fetchedAt`.
  const { refresh: refreshRate } = useGoldRate();
  const [scanError, setScanError] = useState<{ code: string; reason: ScanErrorReason } | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [customer, setCustomer] = useState<CustomerDraft>(EMPTY_CUSTOMER);
  const [addUnit, setAddUnit] = useState<"COIN" | "OUNCE" | null>(null);

  async function handleSignOut() {
    await logout();
    router.push("/login");
  }

  const showScanError = useCallback((code: string, reason: ScanErrorReason) => {
    setScanError({ code, reason });
    setTimeout(() => setScanError(null), 5000);
  }, []);

  const handleScan = useCallback(
    async (code: string) => {
      setScanError(null);
      try {
        const product = await api.get<ProductLookup>(`/products/lookup/${code}`);
        // Money arrives as decimal strings or numbers (NEX-54). The cart does
        // arithmetic on these for the rest of the sale, so they become numbers
        // here, once. A lookup that cannot be priced is refused: adding it
        // would put NaN — or a silent $0 — on the till.
        const goldRate24k = toFiniteNumber(product.gold_rate_24k);
        const unitPrice = toFiniteNumber(product.final_price);
        if (goldRate24k === null || unitPrice === null) {
          // The item exists, so this is not a mistyped barcode and must not
          // read as one. It is a data fault: say so, and leave a line for
          // whoever is asked to look.
          console.error(`[pos] lookup for "${code}" returned no readable price or rate`, {
            final_price: product.final_price,
            gold_rate_24k: product.gold_rate_24k,
          });
          showScanError(code, "cannot-price");
          return;
        }
        addItem({
          cartId: `${product.id}-${Date.now()}`,
          kind: "PRODUCT",
          productId: product.id,
          code: product.code,
          nameEn: product.name_en,
          karat: product.karat,
          weightGrams: Number(product.weight_grams),
          quantity: 1,
          goldRate24k,
          unitPrice,
          finalPrice: unitPrice,
          available: product.on_hand_qty,
          imageUrl: product.photo_url ?? undefined,
        });
      } catch {
        showScanError(code, "not-found");
      }
    },
    [addItem, showScanError]
  );

  useScanner(handleScan);

  function handleCheckout() {
    if (items.length === 0 || !customerReady(customer)) return;
    setConfirming(true);
  }

  /** Today's rate, VAT and price for every line, so the dialog shows the total the server will accept. */
  async function refreshPrices() {
    await Promise.all([
      refreshRate(),
      mutate("/settings"),
      ...items.map(async (i) => {
        // A price that cannot be read leaves its line as it was: the server refuses a wrong total again.
        const price = await api.get<Pick<UnitPrice, "final_price" | "gold_rate_24k">>(pricePath(i)).catch(() => null);
        const goldRate24k = toFiniteNumber(price?.gold_rate_24k);
        const unitPrice = toFiniteNumber(price?.final_price);
        if (goldRate24k !== null && unitPrice !== null) repriceItem(i.cartId, { goldRate24k, unitPrice });
      }),
    ]);
  }

  async function submitOrder(ack?: StaleRateAck) {
    if (items.length === 0) return;
    setCheckoutError(null);
    setCheckingOut(true);
    try {
      const order = await api.post<{ id: string }>("/orders", {
        items: items.map((i) => {
          if (i.kind === "COIN") {
            return { item_kind: "COIN", coin_type_id: i.coinTypeId, quantity: i.quantity };
          }
          if (i.kind === "OUNCE") {
            return { item_kind: "OUNCE", ounce_type_id: i.ounceTypeId, quantity: i.quantity };
          }
          return { item_kind: "PRODUCT", product_id: i.productId, quantity: i.quantity };
        }),
        // No payment_method: the order is PENDING until the cashier collects.
        customer_name: customer.name.trim(),
        // Always the details: the server matches a returning customer by phone
        // (and adds any new email / notes to what it already has).
        customer: {
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          email: customer.email.trim() || null,
          notes: customer.notes.trim() || null,
        },
        discount_percent: discountPercent || 0,
        // What the dialog shows; the server refuses (409) when its own total differs.
        expected_total_usd: total.toFixed(2),
        stale_rate_ack: ack ?? null,
      });
      clear();
      setConfirming(false);
      // Clear the customer too: the next order is for the next customer.
      setCustomer(EMPTY_CUSTOMER);
      router.push(`/pos/confirmation/${order.id}`);
    } catch (err) {
      // The server is the enforcement point. A 409 can arrive without the dialog
      // ever having shown the notice — a stale tab, or the rate ageing past the
      // threshold mid-cart. Keep the dialog open so the cashier can confirm.
      // The guard's own sentence when it is a stale-rate refusal (its `message`
      // is the detail's readable part), any other reason the server gave, or
      // the translated fallback when it gave none.
      setCheckoutError(refusalMessage(err, t.checkout.failed, t));
      // Pull the rate (and market_closed) and the prices now; don't wait for the
      // 30s poll. Without this the dialog shows the server's message over the old
      // total and a still-enabled button, which just 409s again.
      if (errorStatus(err) === 409) await refreshPrices();
    } finally {
      setCheckingOut(false);
    }
  }

  return (
    // flex-1, not h-screen: the POS layout is a column with a definite height,
    // so the till divides up what the stale-rate banner leaves. min-h-0 is what
    // lets the inner overflow panes shrink instead of inflating the page.
    <div className="flex flex-col flex-1 min-h-0 bg-pos-bg">
      {/* Top bar */}
      <header className="min-h-14 border-b border-white/10 flex flex-wrap items-center px-4 md:px-6 py-2 shrink-0 gap-3 md:gap-6">
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-serif text-gold text-xl tracking-widest">{t.appName}</span>
          <span className="text-pos-gray/40 text-xs">·</span>
          <span className="text-pos-gray text-xs uppercase tracking-widest">{t.pos.pointOfSale}</span>
        </div>

        <PosModeTabs />

        <div className="hidden lg:flex flex-1 justify-center">
          <GoldRateCard compact />
        </div>

        <div className="ms-auto flex items-center gap-5 shrink-0">
          <div className="hidden md:flex flex-col items-end">
            <TodayInBeirut className="text-pos-gray text-[10px] uppercase tracking-widest" />
            {mounted && user && (
              <span className="text-pos-cream text-xs mt-0.5">{user.name}</span>
            )}
          </div>
          <LanguageSwitcher variant="dark" />
          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 text-pos-gray hover:text-pos-cream text-xs transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">{t.pos.signOut}</span>
          </button>
        </div>
      </header>

      {/* Body — stacks vertically on mobile, side-by-side on md+ */}
      <div className={cn("flex flex-col md:flex-row flex-1 overflow-hidden", isRTL && "md:flex-row-reverse")}>
        {/* Scan/capture panel */}
        <aside className="w-full md:w-[22rem] border-b md:border-b-0 md:border-e border-white/10 p-4 md:p-6 shrink-0 overflow-y-auto">
          <ScanPanel onScan={handleScan} scanError={scanError?.code ?? null} scanErrorReason={scanError?.reason} />

          <div className="mt-8 space-y-2">
            <p className="text-pos-gray text-[10px] uppercase tracking-widest">
              {t.pos.addBullion}
            </p>
            <button
              onClick={() => setAddUnit("COIN")}
              className="flex items-center gap-2 w-full px-4 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-pos-cream text-sm transition-colors"
            >
              <Coins className="w-4 h-4 text-gold shrink-0" />
              {t.pos.addCoin}
            </button>
            <button
              onClick={() => setAddUnit("OUNCE")}
              className="flex items-center gap-2 w-full px-4 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-pos-cream text-sm transition-colors"
            >
              <Layers className="w-4 h-4 text-gold shrink-0" />
              {t.pos.addOunceBar}
            </button>
          </div>

          <div className="lg:hidden mt-8">
            <p className="text-pos-gray text-[10px] uppercase tracking-widest mb-3">
              {t.pos.liveGoldRate}
            </p>
            <GoldRateCard />
          </div>
        </aside>

        <main className="flex-1 flex flex-col overflow-hidden">
          <CheckoutPanel
            customer={customer}
            onCustomerChange={setCustomer}
            onCheckout={handleCheckout}
            checkingOut={checkingOut}
          />
        </main>
      </div>

      {addUnit && (
        <AddUnitDialog
          kind={addUnit}
          onClose={() => setAddUnit(null)}
          onAdded={() => setAddUnit(null)}
        />
      )}

      <CheckoutConfirmDialog
        open={confirming}
        items={items}
        subtotal={subtotal}
        vat={vat}
        vatPercent={vatPercent}
        discountPercent={discountPercent}
        discountAmount={discountAmount}
        total={total}
        customerName={customer.name.trim()}
        customerPhone={customer.phone.trim()}
        returningOrders={customer.match ? customer.match.paid_orders : null}
        submitting={checkingOut}
        error={checkoutError}
        onConfirm={submitOrder}
        onCancel={() => {
          setCheckoutError(null);
          setConfirming(false);
        }}
      />
    </div>
  );
}

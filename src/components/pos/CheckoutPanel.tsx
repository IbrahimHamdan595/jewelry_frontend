"use client";
import { ShoppingCart } from "lucide-react";
import { CartItem } from "./CartItem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomerFields, customerReady, type CustomerDraft } from "./CustomerFields";
import { formatUSD } from "@/lib/utils";
import { useCart } from "@/hooks/useCart";
import { useLang } from "@/context/LanguageContext";

interface Props {
  customer: CustomerDraft;
  onCustomerChange: (c: CustomerDraft) => void;
  onCheckout: () => void;
  checkingOut: boolean;
}

export function CheckoutPanel({
  customer,
  onCustomerChange,
  onCheckout,
  checkingOut,
}: Props) {
  const {
    items, removeItem, updateQuantity, subtotal, vat, total,
    vatPercent, maxDiscountPercent, discountPercent, setDiscountPercent, discountAmount,
  } = useCart();
  const { t } = useLang();

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 pt-5 pb-3 shrink-0 flex items-center justify-between border-b border-white/5">
        <div>
          <p className="text-pos-gray text-[10px] uppercase tracking-widest">
            {t.checkout.currentSale}
          </p>
          <p className="text-pos-cream text-sm mt-0.5">
            {items.length === 0
              ? t.checkout.noItems
              : t.checkout.itemCount(items.length)}
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-pos-gray px-6">
          <ShoppingCart className="w-12 h-12 mb-4 opacity-30" />
          <p className="font-serif italic text-lg opacity-60">
            {t.checkout.scanToBegin}
          </p>
          <p className="text-xs opacity-50 mt-1">
            {t.checkout.itemsAppearHere}
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
          {items.map((item) => (
            <CartItem key={item.cartId} item={item} onRemove={removeItem} onQuantityChange={updateQuantity} />
          ))}
        </div>
      )}

      <div className="border-t border-white/10 px-6 py-5 space-y-4 shrink-0 bg-pos-bg/60">
        {/* Inputs sit inside their labels (NEX-64): a click on the text focuses
            the field and a screen reader announces it by name. */}
        {/* Who the customer is: required on every order, so the owner can
            follow each customer's orders and interests. */}
        <CustomerFields value={customer} onChange={onCustomerChange} />

        {/* No payment method here: the order is created PENDING and the cashier
            records how the customer paid when they collect (/pos/cashier). */}
        {maxDiscountPercent > 0 && (
          <label className="block">
            <span className="text-pos-gray text-[10px] uppercase tracking-widest mb-1.5 block">
              {t.checkout.discountPctMax(maxDiscountPercent)}
            </span>
            <Input
              dark
              type="number"
              min={0}
              max={maxDiscountPercent}
              step="0.5"
              value={discountPercent || ""}
              onChange={(e) => setDiscountPercent(Number(e.target.value))}
              placeholder="0"
            />
          </label>
        )}

        <div className="space-y-1.5 text-sm pt-3 border-t border-white/5">
          <div className="flex justify-between text-pos-gray">
            <span>{t.common.subtotal}</span>
            <span>{formatUSD(subtotal)}</span>
          </div>
          <div className="flex justify-between text-pos-gray">
            <span>{t.checkout.vatLine(vatPercent)}</span>
            <span>{formatUSD(vat)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-gold">
              <span>{t.checkout.discountLine(discountPercent)}</span>
              <span>−{formatUSD(discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-white/5">
            <span className="font-serif text-base text-pos-cream uppercase tracking-widest">
              {t.common.total}
            </span>
            <span className="font-serif text-2xl font-bold text-gold">
              {formatUSD(total)}
            </span>
          </div>
        </div>

        {items.length > 0 && !customerReady(customer) && (
          <p className="text-pos-gray text-[11px]">{t.checkout.customerRequired}</p>
        )}
        <Button
          className="w-full py-4 text-sm tracking-widest"
          onClick={onCheckout}
          disabled={checkingOut || items.length === 0 || !customerReady(customer)}
        >
          {checkingOut
            ? t.checkout.processing
            : items.length === 0
              ? t.checkout.addItemsToCheckout
              : t.checkout.checkoutTotal(formatUSD(total))}
        </Button>
      </div>
    </div>
  );
}

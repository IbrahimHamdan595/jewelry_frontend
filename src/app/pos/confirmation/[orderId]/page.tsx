"use client";
import { Ltr } from "@/components/shared/Ltr";
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import useSWR from "swr";
import Link from "next/link";
import { apiFetcher } from "@/lib/api-client";
import { canAccess } from "@/lib/access";
import { formatUSD, formatLBP } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { useStoredUser } from "@/hooks/useStoredUser";
import { StatusBadge } from "@/components/shared/StatusBadge";
import type { Order } from "@/types/api";

/**
 * Shown after the POS creates an order. The order is PENDING: the customer
 * takes the order number to the cashier, who collects payment and prints the
 * receipt there (/pos/cashier). So there is no receipt here — an unpaid order
 * has none.
 */
export default function ConfirmationPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const router = useRouter();
  const { t } = useLang();
  const user = useStoredUser();
  const { data: order } = useSWR<Order>(`/orders/${orderId}`, apiFetcher);
  // Someone who may take the money (a cashier, or the owner, who built the
  // order themselves) can go straight to collecting it.
  const canCollect = user ? canAccess(user.role, "/pos/cashier") : false;

  useEffect(() => {
    const timer = setTimeout(() => router.push("/pos"), 30000);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <div className="min-h-screen bg-pos-bg flex flex-col items-center justify-center px-4">
      {/* Animated checkmark */}
      <div className="mb-8 animate-scale-in">
        <svg width="80" height="80" viewBox="0 0 80 80" aria-hidden>
          <circle cx="40" cy="40" r="36" fill="none" stroke="#C9A84C" strokeWidth="3" />
          <path
            d="M24 40 L35 52 L56 28"
            fill="none"
            stroke="#C9A84C"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="50"
            className="animate-check-draw"
          />
        </svg>
      </div>

      <h1 className="font-serif text-3xl text-gold tracking-widest mb-2">{t.checkout.orderCreated}</h1>
      {order?.customer_name && (
        <p className="font-serif italic text-xl text-pos-cream/70 mb-2">{t.checkout.thankYou(order.customer_name)}</p>
      )}
      {order?.status === "PENDING" && (
        <p className="text-pos-cream text-sm mb-8 text-center max-w-sm">{t.checkout.payAtCashier}</p>
      )}

      {order && (
        <div className="bg-white/5 border border-white/10 rounded-xl p-8 w-full max-w-sm space-y-4 text-center">
          <div>
            <div className="text-pos-gray text-[10px] uppercase tracking-widest">{t.checkout.orderNumber}</div>
            {/* Large: the customer reads it out at the cashier. */}
            <div className="font-mono text-2xl text-pos-cream mt-1"><Ltr>{order.order_number}</Ltr></div>
          </div>
          <div className="font-serif text-5xl text-gold font-bold">{formatUSD(order.total_usd)}</div>
          <div className="text-pos-gray text-xs">{formatLBP(order.total_lbp)}</div>
          <div className="flex justify-center"><StatusBadge status={order.status} variant="dark" /></div>
          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div>
              <div className="text-pos-gray text-[10px] uppercase tracking-widest">{t.checkout.items}</div>
              <div className="text-pos-cream text-sm mt-1">{order.items.length}</div>
            </div>
            <div>
              <div className="text-pos-gray text-[10px] uppercase tracking-widest">{t.checkout.createdBy}</div>
              <div className="text-pos-cream text-sm mt-1 truncate">{order.cashier.name}</div>
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-3 mt-8">
        {canCollect && order?.status === "PENDING" && (
          <Link href={`/pos/cashier?order=${orderId}`} className="px-5 py-3 border border-white/20 rounded text-sm hover:bg-white/5 transition-colors">{t.checkout.collectNow}</Link>
        )}
        <Link href="/pos" className="px-8 py-3 bg-gold hover:bg-gold-dark text-pos-bg font-semibold rounded text-sm tracking-wider transition-colors">{t.checkout.newOrder}</Link>
      </div>

      <p className="text-pos-gray/40 text-xs mt-6">{t.checkout.returningToPos}</p>
    </div>
  );
}

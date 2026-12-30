"use client";
import { cn } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import type { OrderStatus } from "@/types/api";

const MAP: Record<OrderStatus, string> = {
  PENDING: "bg-status-pending/15 text-status-pending",
  COMPLETED: "bg-status-completed/15 text-status-completed",
  REFUNDED: "bg-status-refunded/15 text-status-refunded",
  PARTIALLY_REFUNDED: "bg-status-refunded/15 text-status-refunded",
  VOIDED: "bg-status-voided/15 text-status-voided",
  CANCELLED: "bg-status-cancelled/15 text-status-cancelled",
};

// On the till's dark screens the colours above are too dark to read.
const DARK: Record<OrderStatus, string> = {
  PENDING: "bg-sky-500/15 text-sky-300",
  COMPLETED: "bg-emerald-500/15 text-emerald-300",
  REFUNDED: "bg-amber-500/15 text-amber-300",
  PARTIALLY_REFUNDED: "bg-amber-500/15 text-amber-300",
  VOIDED: "bg-red-500/15 text-red-300",
  CANCELLED: "bg-gray-500/15 text-gray-300",
};

/**
 * The order-status pill on the orders list, the order detail and the
 * dashboard. The wording is the dictionary's (t.orders.status — the same map
 * the list's filter buttons use); a status this build has no name for falls
 * back to the enum, spaced and lowercased, rather than an empty pill.
 * `variant="dark"` is for the POS screens (bg-pos-bg).
 */
export function StatusBadge({ status, variant = "light" }: { status: OrderStatus; variant?: "light" | "dark" }) {
  const { t } = useLang();
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase", (variant === "dark" ? DARK : MAP)[status])}>
      {t.orders.status[status] ?? status.replace(/_/g, " ").toLowerCase()}
    </span>
  );
}

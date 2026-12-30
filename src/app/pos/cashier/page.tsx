"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { LogOut, Search, Receipt as ReceiptIcon } from "lucide-react";
import { api, apiFetcher, errorMessage } from "@/lib/api-client";
import { logout } from "@/lib/auth";
import { refusalMessage } from "@/lib/refusals";
import { cn, formatLBP, formatUSD } from "@/lib/utils";
import { useFormat } from "@/hooks/useFormat";
import { useLang } from "@/context/LanguageContext";
import { useStoredUser } from "@/hooks/useStoredUser";
import { PosModeTabs } from "@/components/pos/PosModeTabs";
import { LanguageSwitcher } from "@/components/shared/LanguageSwitcher";
import { TodayInBeirut } from "@/components/shared/TodayInBeirut";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Ltr } from "@/components/shared/Ltr";
import { ErrorState } from "@/components/ui/error-state";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import type { Order, OrderListResponse, PaymentMethod } from "@/types/api";

type Filter = "PENDING" | "COMPLETED" | "CANCELLED" | "ALL";
const FILTERS: Filter[] = ["PENDING", "COMPLETED", "CANCELLED", "ALL"];
// What the till offers. CREDIT (sale on account) needs a customer account and
// stays a back-office operation, as it was before.
const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "CARD", "MIXED"];
// New showroom orders appear without the cashier touching anything.
const REFRESH_MS = 5000;

/**
 * Cashier desk. Orders created on the POS (by the showroom or the till) wait
 * here as PENDING. The customer gives their order number; the cashier finds
 * it, takes the money, and prints the receipt. A pending order the customer
 * walks away from is cancelled here, which puts its stock back.
 */
export default function CashierPage() {
  const router = useRouter();
  const { t } = useLang();
  const c = t.cashier;
  const { formatDateTime } = useFormat();
  const user = useStoredUser();

  const [filter, setFilter] = useState<Filter>("PENDING");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // ?order=<id> (from the POS confirmation's "Collect payment"): open it.
  // Read once on mount rather than through useSearchParams, which would make
  // this page need a Suspense boundary for nothing.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("order");
    if (id) setSelectedId(id);
  }, []);

  const params = new URLSearchParams({ page_size: "100" });
  if (filter !== "ALL") params.set("status", filter);
  if (search.trim()) params.set("search", search.trim());
  const list = useSWR<OrderListResponse>(`/orders?${params}`, apiFetcher, { refreshInterval: REFRESH_MS });

  async function handleSignOut() {
    await logout();
    router.push("/login");
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-pos-bg">
      <header className="min-h-14 border-b border-white/10 flex flex-wrap items-center px-4 md:px-6 py-2 shrink-0 gap-3 md:gap-6">
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-serif text-gold text-xl tracking-widest">{t.appName}</span>
          <span className="text-pos-gray/40 text-xs">·</span>
          <span className="text-pos-gray text-xs uppercase tracking-widest">{c.title}</span>
        </div>
        <PosModeTabs />
        <div className="ms-auto flex items-center gap-5 shrink-0">
          <div className="hidden md:flex flex-col items-end">
            <TodayInBeirut className="text-pos-gray text-[10px] uppercase tracking-widest" />
            {user && <span className="text-pos-cream text-xs mt-0.5">{user.name}</span>}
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

      <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
        {/* Order queue */}
        <aside className="w-full md:w-[24rem] border-b md:border-b-0 md:border-e border-white/10 flex flex-col min-h-0 shrink-0 max-h-[45vh] md:max-h-none">
          <div className="p-4 space-y-3 shrink-0 border-b border-white/5">
            <label className="relative block">
              <span className="sr-only">{c.searchLabel}</span>
              <Search className="w-4 h-4 text-pos-gray absolute top-1/2 -translate-y-1/2 start-3" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={c.searchPlaceholder}
                className="w-full bg-white/5 border border-white/10 rounded-lg ps-9 pe-3 py-2 text-sm text-pos-cream placeholder:text-pos-gray/60 focus:outline-none focus:border-gold"
              />
            </label>
            <div className="flex gap-1 flex-wrap" role="group" aria-label={c.title}>
              {FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  aria-pressed={filter === f}
                  className={cn(
                    "px-3 py-1.5 rounded text-[11px] uppercase tracking-widest transition-colors",
                    filter === f ? "bg-gold text-black font-semibold" : "bg-white/5 text-pos-gray hover:text-pos-cream",
                  )}
                >
                  {c.filters[f]}
                </button>
              ))}
            </div>
            <p className="text-pos-gray/50 text-[10px]">{c.autoRefresh}</p>
          </div>

          <div className="flex-1 overflow-y-auto">
            {list.error && !list.data && (
              <div className="p-4">
                <ErrorState variant="dark" title={c.loadFailed} error={list.error} onRetry={() => list.mutate()} retrying={list.isValidating} />
              </div>
            )}
            {!list.error && !list.data && (
              <div className="p-4 space-y-2" aria-hidden>
                {[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-lg bg-white/5 animate-pulse" />)}
              </div>
            )}
            {list.data && list.data.items.length === 0 && (
              <p className="p-6 text-center text-pos-gray text-sm">{filter === "PENDING" ? c.emptyPending : c.empty}</p>
            )}
            <ul className="divide-y divide-white/5">
              {list.data?.items.map((o) => (
                <li key={o.id}>
                  <button
                    onClick={() => setSelectedId(o.id)}
                    aria-current={selectedId === o.id}
                    aria-label={c.openOrder(o.order_number)}
                    className={cn(
                      "w-full text-start px-4 py-3 transition-colors",
                      selectedId === o.id ? "bg-gold/10" : "hover:bg-white/5",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-sm text-pos-cream"><Ltr>{o.order_number}</Ltr></span>
                      <span className="font-serif text-lg text-gold">{formatUSD(o.total_usd)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 mt-1">
                      <span className="text-pos-gray text-xs truncate">
                        <bdi>{o.customer_name ?? t.checkout.walkIn}</bdi> · {t.checkout.itemCount(o.item_count)}
                      </span>
                      <StatusBadge status={o.status} variant="dark" />
                    </div>
                    <div className="text-pos-gray/60 text-[11px] mt-0.5">{c.createdBy(o.cashier.name, formatDateTime(o.created_at))}</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Selected order */}
        <main className="flex-1 overflow-y-auto">
          {selectedId ? (
            <OrderPanel
              key={selectedId}
              orderId={selectedId}
              onChanged={() => list.mutate()}
              onPaid={(id) => router.push(`/pos/receipt/${id}`)}
            />
          ) : (
            <div className="h-full flex items-center justify-center p-8 text-pos-gray">
              <p className="font-serif italic text-lg opacity-70">{c.selectOrder}</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function OrderPanel({ orderId, onChanged, onPaid }: { orderId: string; onChanged: () => void; onPaid: (id: string) => void }) {
  const { t, lang } = useLang();
  const c = t.cashier;
  const { formatDateTime } = useFormat();
  const { data: order, error, isValidating, mutate } = useSWR<Order>(`/orders/${orderId}`, apiFetcher);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Which "are you sure?" popup is open, and its own error line.
  const [asking, setAsking] = useState<"collect" | "cancel" | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  if (error && !order) {
    return (
      <div className="p-6">
        <ErrorState variant="dark" error={error} onRetry={() => mutate()} retrying={isValidating} />
      </div>
    );
  }
  if (!order) {
    return <div className="p-6"><div className="h-64 rounded-xl bg-white/5 animate-pulse" aria-hidden /></div>;
  }

  function ask(which: "collect" | "cancel") {
    setActionError(null);
    setDialogError(null);
    setAsking(which);
  }

  async function collect() {
    setDialogError(null);
    setBusy(true);
    try {
      await api.post(`/orders/${orderId}/pay`, { payment_method: method });
      setAsking(null);
      onChanged();
      onPaid(orderId);
    } catch (e) {
      setDialogError(refusalMessage(e, c.payFailed, t));
      // Someone else may have paid or cancelled it meanwhile: show what it is now.
      mutate();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!reason.trim()) {
      setDialogError(c.cancelReasonRequired);
      return;
    }
    setDialogError(null);
    setBusy(true);
    try {
      await api.post(`/orders/${orderId}/cancel`, { reason: reason.trim() });
      setAsking(null);
      setReason("");
      mutate();
      onChanged();
    } catch (e) {
      setDialogError(errorMessage(e, c.cancelFailed));
      mutate();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const pending = order.status === "PENDING";
  const discountAmount = Number(order.discount_amount);

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-mono text-2xl text-pos-cream"><Ltr>{order.order_number}</Ltr></h2>
          <p className="text-pos-gray text-xs mt-1">{c.createdBy(order.cashier.name, formatDateTime(order.created_at))}</p>
          {order.customer_name && (
            <p className="text-pos-cream/80 text-sm mt-1">
              <bdi>{order.customer_name}</bdi>
              {order.customer?.phone && <> · <bdi dir="ltr">{order.customer.phone}</bdi></>}
            </p>
          )}
          {order.paid_at && (
            <p className="text-pos-gray text-xs mt-1">{c.paidBy(order.paid_by_user?.name ?? "—", formatDateTime(order.paid_at))}</p>
          )}
          {order.status === "CANCELLED" && order.void_reason && (
            <p className="text-pos-gray text-xs mt-1">{c.cancelledBy(order.void_reason)}</p>
          )}
        </div>
        <StatusBadge status={order.status} variant="dark" />
      </div>

      <ul className="rounded-xl border border-white/10 divide-y divide-white/5">
        {order.items.map((it) => (
          <li key={it.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <div className="text-pos-cream text-sm truncate">{(lang === "ar" && it.product_name_ar) || it.product_name}</div>
              <div className="text-pos-gray/70 text-[11px] font-mono mt-0.5">
                <Ltr>{it.product_code}</Ltr> · <Ltr>{it.karat}</Ltr> · <Ltr>{Number(it.weight_grams)}</Ltr>{t.dashboard.grams}
              </div>
            </div>
            <div className="text-end shrink-0">
              <div className="text-pos-gray text-xs">×{it.quantity}</div>
              <div className="text-pos-cream text-sm">{formatUSD(it.final_price)}</div>
            </div>
          </li>
        ))}
      </ul>

      <div className="space-y-1.5 text-sm">
        <div className="flex justify-between text-pos-gray"><span>{t.common.subtotal}</span><span>{formatUSD(order.subtotal)}</span></div>
        <div className="flex justify-between text-pos-gray"><span>{t.checkout.vatLine(Number(order.vat_percent))}</span><span>{formatUSD(order.vat_amount)}</span></div>
        {discountAmount > 0 && (
          <div className="flex justify-between text-gold"><span>{t.checkout.discountLine(Number(order.discount_percent))}</span><span>−{formatUSD(discountAmount)}</span></div>
        )}
        <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-white/10">
          <span className="font-serif text-pos-cream uppercase tracking-widest">{t.common.total}</span>
          <span className="font-serif text-3xl font-bold text-gold">{formatUSD(order.total_usd)}</span>
        </div>
        <div className="flex justify-between text-pos-gray text-xs"><span /><span>{formatLBP(order.total_lbp)}</span></div>
      </div>

      {pending && (
        <div className="space-y-4">
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="text-pos-gray text-[10px] uppercase tracking-widest mb-1.5 block">{t.checkout.paymentMethod}</legend>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_METHODS.map((p) => (
                <button
                  key={p}
                  onClick={() => setMethod(p)}
                  aria-pressed={method === p}
                  disabled={busy}
                  className={cn(
                    "py-2.5 rounded text-xs font-medium border transition-colors",
                    method === p
                      ? "bg-gold border-gold text-pos-bg"
                      : "border-white/15 text-pos-gray hover:border-white/30 hover:text-pos-cream",
                  )}
                >
                  {t.checkout.paymentMethods[p]}
                </button>
              ))}
            </div>
          </fieldset>
          <button
            onClick={() => ask("collect")}
            disabled={busy}
            className="w-full py-4 rounded bg-gold text-pos-bg text-sm font-semibold tracking-widest hover:bg-gold/90 disabled:opacity-50"
          >
            {busy ? c.collecting : c.collect(formatUSD(order.total_usd))}
          </button>
          <button
            onClick={() => ask("cancel")}
            disabled={busy}
            className="w-full py-2.5 rounded border border-red-400/40 text-red-300 text-xs hover:bg-red-500/10 disabled:opacity-50"
          >
            {c.cancelOrder}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={asking === "collect"}
        variant="dark"
        title={t.confirm.collectTitle}
        message={t.confirm.collectMessage(
          formatUSD(order.total_usd), t.checkout.paymentMethods[method], order.order_number, order.customer_name,
        )}
        confirmLabel={t.confirm.collectConfirm}
        cancelLabel={t.confirm.keep}
        busy={busy}
        busyLabel={c.collecting}
        error={dialogError}
        onConfirm={collect}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === "cancel"}
        variant="dark"
        tone="danger"
        title={t.confirm.cancelTitle}
        message={t.confirm.cancelMessage(order.order_number)}
        confirmLabel={t.confirm.cancelConfirm}
        cancelLabel={t.confirm.keep}
        busy={busy}
        busyLabel={c.cancelling}
        error={dialogError}
        onConfirm={cancel}
        onCancel={() => setAsking(null)}
      >
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={c.cancelReason}
          aria-label={c.cancelReason}
          disabled={busy}
          className="w-full bg-white/5 border border-white/10 rounded px-3 py-2 text-sm text-pos-cream placeholder:text-pos-gray/60 focus:outline-none focus:border-red-300"
        />
      </ConfirmDialog>

      {/* Paid (or later refunded): the receipt can be printed again at any time. */}
      {(order.status === "COMPLETED" || order.status === "PARTIALLY_REFUNDED" || order.status === "REFUNDED") && (
        <a
          href={`/pos/receipt/${order.id}`}
          className="flex items-center justify-center gap-2 w-full py-3 rounded border border-white/20 text-pos-cream text-sm hover:bg-white/5"
        >
          <ReceiptIcon className="w-4 h-4" aria-hidden /> {c.printReceipt}
        </a>
      )}

      {actionError && (
        <p role="alert" className="text-red-300 text-xs bg-red-500/10 border border-red-500/30 rounded p-2.5">{actionError}</p>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import useSWR from "swr";
import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";
import { api, apiFetcher, errorMessage } from "@/lib/api-client";
import { ErrorState } from "@/components/ui/error-state";
import { CardSkeleton, Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Ltr } from "@/components/shared/Ltr";
import { formatUSD } from "@/lib/utils";
import { useFormat } from "@/hooks/useFormat";
import { useLang } from "@/context/LanguageContext";
import type { CustomerDetail, CustomerInterestBucket } from "@/types/api";

type Draft = { name: string; phone: string; email: string; notes: string };

/**
 * One customer: who they are, how often they buy and what they spend, and
 * what they are interested in — what they bought, and what they ordered but
 * left (pending or cancelled), by item, category and karat.
 */
export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useLang();
  const c = t.customers;
  const { formatDate, formatDateTime } = useFormat();
  const { data, error, isValidating, mutate } = useSWR<CustomerDetail>(`/customers/${id}`, apiFetcher);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (error && !data) return <ErrorState error={error} onRetry={() => mutate()} retrying={isValidating} />;
  if (!data) {
    return (
      <div className="space-y-6 max-w-5xl">
        <Skeleton className="h-8 w-64" />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await api.patch<CustomerDetail>(`/customers/${id}`, draft);
      await mutate(updated, { revalidate: false });
      setDraft(null);
      setConfirming(false);
    } catch (e) {
      setSaveError(errorMessage(e, c.saveFailed));
    } finally {
      setSaving(false);
    }
  }

  const s = data.stats;
  const tiles: [string, string][] = [
    [c.statPaid, String(s.paid_orders)],
    [c.statSpent, formatUSD(s.total_spent)],
    [c.statAvg, formatUSD(s.avg_order_value)],
    [c.statPending, String(s.pending_orders)],
    [c.statCancelled, String(s.cancelled_orders)],
    [c.statLast, s.last_order_at ? formatDate(s.last_order_at) : "—"],
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      <Link href="/admin/customers" className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gold">
        <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden /> {c.back}
      </Link>

      {/* Who they are */}
      <section className="bg-white rounded-lg border border-gray-100 shadow-sm p-5">
        {draft ? (
          <div className="space-y-3 max-w-lg">
            {(["name", "phone", "email", "notes"] as const).map((f) => (
              <label key={f} className="block">
                <span className="text-xs text-gray-500 mb-1 block">{c.fields[f]}</span>
                {f === "notes" ? (
                  <textarea
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                    rows={3}
                    className="w-full border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-gold"
                  />
                ) : (
                  <input
                    value={draft[f]}
                    dir={f === "name" ? undefined : "ltr"}
                    onChange={(e) => setDraft({ ...draft, [f]: e.target.value })}
                    className="w-full border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-gold"
                  />
                )}
              </label>
            ))}
            <div className="flex gap-2">
              <button onClick={() => { setSaveError(null); setConfirming(true); }} className="px-4 py-2 bg-gold text-white text-xs rounded">{t.common.save}</button>
              <button onClick={() => setDraft(null)} className="px-4 py-2 border rounded text-xs">{t.common.cancel}</button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-gray-800">{data.name}</h2>
              <div className="text-sm text-gray-600 mt-1 space-x-3 rtl:space-x-reverse">
                {data.phone && <span className="font-mono"><Ltr>{data.phone}</Ltr></span>}
                {data.email && <span><Ltr>{data.email}</Ltr></span>}
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {c.since(formatDate(data.created_at))}
                {data.created_by_name && <> · {c.addedBy(data.created_by_name)}</>}
              </p>
            </div>
            <button
              onClick={() => setDraft({ name: data.name, phone: data.phone ?? "", email: data.email ?? "", notes: data.notes ?? "" })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-gray-200 rounded hover:bg-gray-50"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden /> {c.edit}
            </button>
          </div>
        )}
      </section>

      {/* How they buy */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="bg-white border border-gray-100 rounded-lg p-4">
            <div className="text-[11px] text-gray-400 uppercase tracking-widest">{label}</div>
            <div className="text-lg font-bold mt-1 text-gray-800">{value}</div>
          </div>
        ))}
      </section>

      {/* What they are interested in */}
      <section className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 pt-4 pb-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-800">{c.interestTitle}</h3>
          <p className="text-xs text-gray-400 mt-0.5">{c.interestHint}</p>
        </div>
        {data.top_items.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-gray-400">{c.noInterest}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  {[c.colItem, t.products.karat, c.colOnOrders, c.colBought, c.colNotBought, c.colLastOrder].map((h, i) => (
                    <th key={i} className="text-start text-xs text-gray-400 uppercase tracking-widest px-4 py-2.5 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.top_items.map((it) => (
                  <tr key={`${it.product_code}-${it.karat}`} className="border-b border-gray-50">
                    <td className="px-4 py-2.5">
                      <div className="text-gray-800">{it.product_name}</div>
                      <div className="text-[11px] text-gray-400 font-mono"><Ltr>{it.product_code}</Ltr> · {t.orders.itemKind[it.item_kind]}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-600">{it.karat}</td>
                    <td className="px-4 py-2.5 font-semibold text-gray-800">{it.orders}</td>
                    <td className="px-4 py-2.5 text-status-completed">{it.bought_qty}</td>
                    <td className="px-4 py-2.5 text-status-pending">{it.not_bought_qty || "—"}</td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{it.last_at ? formatDate(it.last_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(data.categories.length > 0 || data.karats.length > 0) && (
          <div className="grid md:grid-cols-2 gap-6 p-5 border-t border-gray-100">
            <Buckets title={c.categoriesTitle} rows={data.categories} lang={lang} labels={c} />
            <Buckets title={c.karatsTitle} rows={data.karats} lang={lang} labels={c} />
          </div>
        )}
      </section>

      {/* Notes the showroom took */}
      <section className="bg-white rounded-lg border border-gray-100 shadow-sm p-5">
        <h3 className="text-sm font-semibold text-gray-800 mb-2">{c.notesTitle}</h3>
        <p className="text-sm text-gray-600 whitespace-pre-line">{data.notes || c.noNotes}</p>
      </section>

      {/* Order history */}
      <section className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <h3 className="px-5 pt-4 pb-3 text-sm font-semibold text-gray-800 border-b border-gray-100">{c.ordersTitle}</h3>
        {data.orders.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-gray-400">{c.noOrders}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  {[t.dashboard.orderNum, t.dashboard.date, t.orders.colItems, t.common.total, t.common.status, ""].map((h, i) => (
                    <th key={i} className="text-start text-xs text-gray-400 uppercase tracking-widest px-4 py-2.5 font-medium">{h.includes("#") ? <Ltr>{h}</Ltr> : h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id} className="border-b border-gray-50">
                    <td className="px-4 py-2.5 font-mono text-xs"><Ltr>{o.order_number}</Ltr></td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{formatDateTime(o.created_at)}</td>
                    <td className="px-4 py-2.5 text-gray-500">{o.item_count}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatUSD(o.total_usd)}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={o.status} /></td>
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/orders/${o.id}`} className="text-gray-400 hover:text-gold text-xs underline">{t.orders.view}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        title={t.confirm.customerSaveTitle}
        message={t.confirm.customerSaveMessage(draft?.name.trim() || data.name)}
        confirmLabel={t.confirm.saveConfirm}
        cancelLabel={t.confirm.keep}
        busy={saving}
        error={saveError}
        onConfirm={save}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

/** Bought vs. not bought, as two stacked bars per category / karat. */
function Buckets({ title, rows, lang, labels }: {
  title: string;
  rows: CustomerInterestBucket[];
  lang: string;
  labels: { colBought: string; colNotBought: string };
}) {
  if (rows.length === 0) return null;
  const max = Math.max(1, ...rows.map((r) => r.bought_qty + r.not_bought_qty));
  return (
    <div>
      <h4 className="text-xs text-gray-500 uppercase tracking-widest mb-2">{title}</h4>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="flex justify-between text-xs text-gray-700 mb-1">
              <span>{(lang === "ar" && r.label_ar) || r.label_en}</span>
              <span className="text-gray-400">
                {labels.colBought} {r.bought_qty} · {labels.colNotBought} {r.not_bought_qty}
              </span>
            </div>
            <div className="h-2 rounded bg-gray-100 flex overflow-hidden" aria-hidden>
              <div className="bg-status-completed" style={{ width: `${(r.bought_qty / max) * 100}%` }} />
              <div className="bg-status-pending/60" style={{ width: `${(r.not_bought_qty / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

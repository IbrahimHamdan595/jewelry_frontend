"use client";
import { useState } from "react";
import useSWR from "swr";
import { apiFetcher } from "@/lib/api-client";
import { ErrorState } from "@/components/ui/error-state";
import { Ltr } from "@/components/shared/Ltr";
import { useLang } from "@/context/LanguageContext";
import { cn, formatGrams, formatUSD, KARATS } from "@/lib/utils";
import type { HoldingItem, Karat } from "@/types/api";
import type { ZakatSummary } from "@/types/zakat";

const sumGrams = (xs: HoldingItem[]) => xs.reduce((a, x) => a + Number(x.grams), 0);
const sumPieces = (xs: HoldingItem[]) => xs.reduce((a, x) => a + (x.qty ?? 0), 0);

type Group = { key: string; name: string; items: HoldingItem[] };

/** What is on hand, karat by karat: tap a karat to see its pieces grouped by category (products) or kind. */
export default function StockSummaryPage() {
  const { t, lang } = useLang();
  const s = t.stockSummary;
  const { data, error, mutate, isValidating } = useSWR<{ items: HoldingItem[] }>("/inventory/holdings", apiFetcher);
  const { data: zakat } = useSWR<ZakatSummary>("/zakat", apiFetcher);
  const [picked, setPicked] = useState<Karat | null>(null);

  if (error && !data) return <ErrorState error={error} onRetry={() => mutate()} retrying={isValidating} />;
  if (!data) return <div className="text-sm text-gray-500">{t.common.loading}</div>;

  const byKarat = new Map(KARATS.map((k) => [k, data.items.filter((i) => i.karat === k)]));
  const karat = picked ?? KARATS.find((k) => byKarat.get(k)!.length > 0) ?? "K21";
  const items = byKarat.get(karat)!;
  const local = (en: string | null, ar: string | null) => (lang === "ar" && ar ? ar : en);

  // Rows come ordered by source then group, so consecutive rows with one key form a group.
  const groups: Group[] = [];
  for (const it of items) {
    const key = it.source === "products" ? `p:${it.group_en ?? ""}` : it.source;
    const name = it.source === "products" ? local(it.group_en, it.group_ar) ?? s.noCategory : s.groups[it.source];
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(it);
    else groups.push({ key, name, items: [it] });
  }
  const itemName = (it: HoldingItem) =>
    local(it.name_en, it.name_ar) ?? (it.source === "lots" ? s.unnamedLot : s.unnamedUsed);
  const digits = karat.slice(1);

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">{s.title}</h2>
        <p className="text-sm text-gray-500 mt-1">{s.subtitle}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {KARATS.map((k) => {
          const xs = byKarat.get(k)!;
          const on = k === karat;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setPicked(k)}
              className={cn(
                "rounded-xl border bg-white p-4 text-start shadow-sm transition-colors",
                on ? "border-gold ring-1 ring-gold" : "border-gray-100 hover:border-gray-300",
                xs.length === 0 && "opacity-60",
              )}
            >
              <div className={cn("text-sm font-semibold", on ? "text-gold-dark" : "text-gray-500")}><Ltr>{k.slice(1)}K</Ltr></div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">
                <Ltr>{formatGrams(sumGrams(xs))}</Ltr> <span className="text-sm font-normal text-gray-400">{t.dashboard.grams}</span>
              </div>
              <div className="mt-0.5 text-xs text-gray-500">{s.pieces(sumPieces(xs))}</div>
            </button>
          );
        })}
      </div>

      <section aria-labelledby="karat-detail" className="rounded-xl border border-gray-100 bg-white shadow-sm overflow-x-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
          <h3 id="karat-detail" className="font-semibold text-gray-900">{s.karatTitle(digits)}</h3>
          <div className="text-sm text-gray-500 tabular-nums">
            <Ltr>{formatGrams(sumGrams(items))}</Ltr> {t.dashboard.grams} · {s.pieces(sumPieces(items))}
          </div>
        </div>
        {items.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-gray-500">{data.items.length === 0 ? s.empty : s.emptyKarat}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-gray-100 text-xs text-gray-500">
                <th scope="col" className="text-start font-medium px-5 py-2">{s.colItem}</th>
                <th scope="col" className="text-start font-medium px-3 py-2">{s.colCode}</th>
                <th scope="col" className="text-end font-medium px-3 py-2">{s.colQty}</th>
                <th scope="col" className="text-end font-medium px-5 py-2">{s.colWeight}</th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.key} className="tabular-nums">
                <tr className="bg-gray-50 font-semibold text-gray-900">
                  <th scope="rowgroup" colSpan={2} className="text-start px-5 py-2">{g.name}</th>
                  <td className="text-end px-3 py-2">{g.items.some((i) => i.qty !== null) ? sumPieces(g.items) : ""}</td>
                  <td className="text-end px-5 py-2"><Ltr>{formatGrams(sumGrams(g.items))}</Ltr></td>
                </tr>
                {g.items.map((it) => (
                  <tr key={it.id} className="border-t border-gray-50">
                    <th scope="row" className="text-start font-normal text-gray-800 ps-8 pe-5 py-2">{itemName(it)}</th>
                    <td className="px-3 py-2 text-gray-500 whitespace-nowrap"><Ltr>{it.code ?? ""}</Ltr></td>
                    <td className="text-end px-3 py-2 text-gray-700">{it.qty ?? <span className="text-gray-300">—</span>}</td>
                    <td className="text-end px-5 py-2 text-gray-700"><Ltr>{formatGrams(Number(it.grams))}</Ltr></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        )}
      </section>

      {zakat && (
        <p className="text-sm text-gray-600">
          {s.as24k}: <strong className="tabular-nums text-gray-900"><Ltr>{formatGrams(Number(zakat.holdings.total_au_grams))}</Ltr> {t.dashboard.grams}</strong>
          {" · "}{s.worth} <strong className="tabular-nums text-gray-900"><Ltr>{formatUSD(zakat.total_au_value_usd)}</Ltr></strong>
          {zakat.gold_rate_is_stale && <span className="ms-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">{s.staleRate}</span>}
        </p>
      )}
    </div>
  );
}

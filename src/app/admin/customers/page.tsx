"use client";
import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { Search } from "lucide-react";
import { apiFetcher } from "@/lib/api-client";
import { ErrorRow } from "@/components/ui/error-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Ltr } from "@/components/shared/Ltr";
import { formatUSD } from "@/lib/utils";
import { useFormat } from "@/hooks/useFormat";
import { useLang } from "@/context/LanguageContext";
import type { CustomerListResponse } from "@/types/api";

type Sort = "recent" | "spent" | "orders" | "name";
const SORTS: Sort[] = ["recent", "spent", "orders", "name"];
const PAGE_SIZE = 25;

/** Every customer the shop knows, with how often they buy and how much. */
export default function CustomersPage() {
  const { t } = useLang();
  const c = t.customers;
  const { formatDate } = useFormat();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ sort, page: String(page), page_size: String(PAGE_SIZE) });
  if (search.trim()) params.set("search", search.trim());
  const { data, error, isValidating, mutate } = useSWR<CustomerListResponse>(`/customers?${params}`, apiFetcher);
  const cols = 7;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-800">{c.title}</h2>

      <div className="flex flex-wrap gap-3 items-end">
        <label className="relative block flex-1 min-w-[14rem] max-w-md">
          <span className="sr-only">{c.searchLabel}</span>
          <Search className="w-4 h-4 text-gray-400 absolute top-1/2 -translate-y-1/2 start-3" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={c.searchPlaceholder}
            className="w-full border border-gray-200 rounded ps-9 pe-3 py-2 text-sm focus:outline-none focus:border-gold"
          />
        </label>
        <label className="block">
          <span className="text-xs text-gray-500 block mb-1">{c.sortLabel}</span>
          <select
            value={sort}
            onChange={(e) => { setSort(e.target.value as Sort); setPage(1); }}
            className="border border-gray-200 rounded px-3 py-2 text-sm bg-white focus:outline-none focus:border-gold"
          >
            {SORTS.map((s) => <option key={s} value={s}>{c.sorts[s]}</option>)}
          </select>
        </label>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/50">
                {[c.colName, c.colPhone, c.colOrders, c.colPending, c.colSpent, c.colLastOrder, ""].map((h, i) => (
                  <th key={i} className="text-start text-xs text-gray-400 uppercase tracking-widest px-4 py-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {error && !data && <ErrorRow cols={cols} error={error} onRetry={() => mutate()} retrying={isValidating} />}
              {!error && !data && <TableSkeleton cols={cols} />}
              {data && data.items.length === 0 && (
                <tr><td colSpan={cols} className="px-4 py-10 text-center text-sm text-gray-400">{c.empty}</td></tr>
              )}
              {data?.items.map((row) => (
                <tr key={row.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                  <td className="px-4 py-3">
                    <div className="text-gray-800 font-medium">{row.name}</div>
                    {row.email && <div className="text-xs text-gray-400"><Ltr>{row.email}</Ltr></div>}
                  </td>
                  <td className="px-4 py-3 text-gray-600 font-mono text-xs"><Ltr>{row.phone ?? "—"}</Ltr></td>
                  <td className="px-4 py-3 text-gray-700">{row.paid_orders}</td>
                  <td className="px-4 py-3 text-gray-500">{row.pending_orders || "—"}</td>
                  <td className="px-4 py-3 font-semibold">{formatUSD(row.total_spent)}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{row.last_order_at ? formatDate(row.last_order_at) : "—"}</td>
                  <td className="px-4 py-3">
                    <Link href={`/admin/customers/${row.id}`} className="text-gold hover:text-gold-dark text-xs underline">{c.view}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && data.total > PAGE_SIZE && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-400">
              {t.orders.showing((page - 1) * PAGE_SIZE + 1, Math.min(page * PAGE_SIZE, data.total), data.total)}
            </span>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 text-xs border rounded disabled:opacity-40">{t.orders.prev}</button>
              <button disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 text-xs border rounded disabled:opacity-40">{t.common.next}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

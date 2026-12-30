"use client";
import { useState } from "react";
import { useRouter, useParams } from "next/navigation";
import useSWR from "swr";
import { Flame, Recycle, AlertCircle, Gem } from "lucide-react";
import { apiFetcher, api, errorMessage } from "@/lib/api-client";
import { ErrorState } from "@/components/ui/error-state";
import { formatGrams, formatUSD, KARATS } from "@/lib/utils";
import { ProductForm } from "@/components/admin/ProductForm";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { useLang } from "@/context/LanguageContext";
import type { Karat, Product, ProductStatus } from "@/types/api";


export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLang();
  const pr = t.products;
  const { data: product, error, isValidating, mutate } = useSWR<Product>(`/products/${id}`, apiFetcher);
  const [melting, setMelting] = useState(false);

  async function handleSave(data: any) {
    await api.patch(`/products/${id}`, data);
    router.push("/admin/products");
  }

  if (error && !product)
    return <ErrorState error={error} onRetry={() => mutate()} retrying={isValidating} />;
  if (!product)
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-5 w-16" />
          </div>
        </div>
        <div className="rounded-lg border border-gray-100 bg-white p-4 shadow-sm flex items-center justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-3 w-72" />
          </div>
          <Skeleton className="h-9 w-20" />
        </div>
        <div className="grid grid-cols-5 gap-6">
          <div className="col-span-3 space-y-4">
            <SkeletonText lines={10} />
          </div>
          <div className="col-span-2 space-y-3">
            <Skeleton className="h-40" />
            <Skeleton className="h-10 w-32" />
          </div>
        </div>
      </div>
    );

  const meltable =
    product.status === "AVAILABLE" || product.status === "INACTIVE";
  // globals.css lays every .font-mono run out left-to-right in RTL, which is
  // right for a machine reference and wrong for the Arabic words around it.
  // So the sentence is split where the reference goes: only the reference is
  // .font-mono, and the wrapper is monospace in LTR alone (ltr:font-mono).
  const [beforeSource, afterSource = ""] = pr.sourceFrom("\u0000").split("\u0000");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-800">
          {product.is_used ? pr.usedProduct : pr.product} — {product.code}
        </h2>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <StatusPill status={product.status} />
          {product.is_used && (
            <span className="text-xs px-2 py-0.5 rounded bg-violet-50 text-violet-700">{pr.used}</span>
          )}
          {product.cost_basis_usd != null && (
            <span className="text-xs text-gray-500">
              {pr.costBasis}: <span className="font-mono">{formatUSD(product.cost_basis_usd)}</span>
            </span>
          )}
          {product.source_ref_type && (
            <span className="text-xs text-gray-400 ltr:font-mono">
              {beforeSource}<span className="font-mono">{product.source_ref_type}:{(product.source_ref_id ?? "").slice(0, 8)}…</span>{afterSource}
            </span>
          )}
        </div>
      </div>

      {/* Stone / diamond section — only when stone data is present */}
      {(product.stone_value_usd != null || product.stone_carats != null || product.stone_count != null || product.stone_cert != null || product.stone_note != null) && (
        <div className="bg-sky-50 border border-sky-100 shadow-sm rounded-lg p-4">
          <div className="text-sm font-medium text-sky-800 flex items-center gap-2 mb-2">
            <Gem className="w-4 h-4" />
            {pr.stoneDetails}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-sky-900">
            {product.stone_carats != null && (
              <span><span className="text-sky-500 font-medium">{pr.carats}:</span> {product.stone_carats} {pr.caratUnit}</span>
            )}
            {product.stone_count != null && (
              <span><span className="text-sky-500 font-medium">{pr.stoneCount}:</span> {product.stone_count}</span>
            )}
            {product.stone_cert != null && product.stone_cert !== "" && (
              <span><span className="text-sky-500 font-medium">{pr.certificateLabel}:</span> {product.stone_cert}</span>
            )}
            {product.stone_value_usd != null && (
              <span><span className="text-sky-500 font-medium">{pr.stoneValueLabel}:</span> {formatUSD(product.stone_value_usd)}</span>
            )}
            {product.stone_note != null && product.stone_note !== "" && (
              <span className="w-full mt-1"><span className="text-sky-500 font-medium">{pr.noteLabel}:</span> {product.stone_note}</span>
            )}
          </div>
        </div>
      )}

      {/* Melt action */}
      <div className="bg-white border border-gray-100 shadow-sm rounded-lg p-4 flex items-center justify-between">
        <div>
          <div className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <Recycle className="w-4 h-4 text-gray-500" />
            {pr.meltTitle}
          </div>
          <div className="text-xs text-gray-500 mt-1">
            {pr.meltHint(product.karat, formatGrams(product.weight_grams))}
            {!meltable && (
              <span className="text-amber-600 ms-2 inline-flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {pr.meltOnlyWhen(pr.status[product.status] ?? product.status)}
              </span>
            )}
          </div>
        </div>
        <button
          onClick={() => setMelting(true)}
          disabled={!meltable}
          className="flex items-center gap-1.5 px-4 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded hover:bg-amber-100 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Flame className="w-4 h-4" />
          {pr.melt}
        </button>
      </div>

      <ProductForm initial={product} onSave={handleSave} />

      {melting && (
        <MeltProductDialog
          product={product}
          onClose={() => setMelting(false)}
          onDone={async () => {
            setMelting(false);
            await mutate();
          }}
        />
      )}
    </div>
  );
}

function StatusPill({ status }: { status: ProductStatus }) {
  const { t } = useLang();
  const map: Record<ProductStatus, string> = {
    AVAILABLE: "bg-green-50 text-green-700",
    SOLD: "bg-blue-50 text-blue-700",
    MELTED: "bg-amber-50 text-amber-800",
    RESERVED: "bg-indigo-50 text-indigo-700",
    INACTIVE: "bg-gray-100 text-gray-500",
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded font-medium ${map[status]}`}>
      {t.products.status[status] ?? status}
    </span>
  );
}

function MeltProductDialog({
  product, onClose, onDone,
}: {
  product: Product;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const { t } = useLang();
  const pr = t.products;
  // The sentence decides where the status goes; split it there so the status
  // keeps its monospace styling wherever the language puts it. A translated
  // status is a word, not a machine value: monospace in LTR only.
  const [beforeStatus, afterStatus = ""] = pr.meltStatusNote("\u0000").split("\u0000");
  const [pieces, setPieces] = useState("1");
  const [overrideWeight, setOverrideWeight] = useState("");
  const [overrideKarat, setOverrideKarat] = useState<Karat | "">("");
  const [notes, setNotes] = useState("");
  const [lotLabel, setLotLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qty = Number(pieces);
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= product.on_hand_qty;
  const unitWeight = Number(product.weight_grams);

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      await api.post("/melts", {
        product_id: product.id,
        quantity: qty,
        override_weight_grams: overrideWeight || null,
        override_karat: overrideKarat || null,
        notes: notes || null,
        lot_label: lotLabel || null,
      });
      await onDone();
    } catch (err) {
      setError(errorMessage(err, pr.meltFailed));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-5 space-y-4">
        <div>
          <div className="text-sm font-medium text-gray-800 flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-600" />
            {pr.meltHeading(product.code)}
          </div>
          <div className="text-xs text-gray-500 mt-1">
            {pr.meltCurrent(product.karat, formatGrams(product.weight_grams))}{" "}
            {beforeStatus}<span className="ltr:font-mono">{pr.status.MELTED}</span>{afterStatus}
          </div>
        </div>

        {product.on_hand_qty > 1 && (
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{pr.meltQuantity}</span>
            <input
              type="number"
              min={1}
              max={product.on_hand_qty}
              step={1}
              value={pieces}
              onChange={(e) => setPieces(e.target.value)}
              className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
            />
          </label>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{qtyOk && qty > 1 ? pr.meltWeightAll(qty) : pr.overrideWeight}</span>
            <input
              type="number"
              step="0.001"
              value={overrideWeight}
              onChange={(e) => setOverrideWeight(e.target.value)}
              placeholder={pr.keep(formatGrams(unitWeight * (qtyOk ? qty : 1)))}
              className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
            />
          </label>
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{pr.overrideKarat}</span>
            <select
              value={overrideKarat}
              onChange={(e) => setOverrideKarat(e.target.value as Karat | "")}
              className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
            >
              <option value="">{pr.keep(product.karat)}</option>
              {KARATS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.lots.lotName}</span>
          <input
            value={lotLabel}
            maxLength={80}
            placeholder={t.lots.lotNamePlaceholder}
            onChange={(e) => setLotLabel(e.target.value)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          />
        </label>

        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.zakat.notesOptional}</span>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          />
        </label>

        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded p-3">{error}</div>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 border border-gray-200 text-sm rounded hover:bg-gray-50 disabled:opacity-60">{t.common.cancel}</button>
          <button
            onClick={submit}
            disabled={saving || !qtyOk}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-sm rounded disabled:opacity-60"
          >
            <Flame className="w-4 h-4" />
            {saving ? pr.melting : pr.confirmMelt}
          </button>
        </div>
      </div>
    </div>
  );
}

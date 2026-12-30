"use client";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import useSWR from "swr";
import { ImagePlus, Star, Trash2, Loader2 } from "lucide-react";
import { useGoldRate } from "@/hooks/useGoldRate";
import { apiFetcher, uploadFile, errorMessage } from "@/lib/api-client";
import { calculatePrice, formatUSD, karatMarkups, KARAT_LABEL, KARATS, toFiniteNumber } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import type { Category, Product, Settings } from "@/types/api";

interface Photo {
  url: string;
  isHero: boolean;
  order: number;
}

interface FormValues {
  name_en: string;
  name_ar: string;
  category: string;
  category_id: string;
  karat: string;
  weight_grams: number;
  margin_percent: number;
  making_charge: number;
  on_hand_qty: number;
  min_stock_qty: number | null;
  // Stone / diamond fields
  has_stones: boolean;
  stone_value_usd: number;
  stone_cost_usd: number;
  stone_carats: number;
  stone_count: number | null;
  stone_cert: string;
  stone_note: string;
}

interface Props {
  initial?: Product;
  // on_hand_qty is left out when editing: quantity changes are stock adjustments (I2).
  onSave: (data: Omit<FormValues, "on_hand_qty"> & { on_hand_qty?: number; photos: Photo[] }) => Promise<void>;
}

/**
 * Whether a stored product has stones. Its Decimal fields arrive as strings,
 * and "0.00" is a truthy string, so the value is read as a number: a stone
 * value above zero is a stone. So is any other stone detail on record — a
 * piece saved with carats and a certificate but no value yet must not open
 * with the box clear, because saving with it clear nulls every stone field.
 */
function hasStones(product: Product): boolean {
  const positive = (n: unknown) => (toFiniteNumber(n) ?? 0) > 0;
  return (
    positive(product.stone_value_usd) ||
    positive(product.stone_cost_usd) ||
    positive(product.stone_carats) ||
    positive(product.stone_count) ||
    Boolean(product.stone_cert?.trim()) ||
    Boolean(product.stone_note?.trim())
  );
}

/** Red border on a field the form refused; the usual grey otherwise. */
function inputClass(invalid: boolean): string {
  return `w-full border ${invalid ? "border-red-500" : "border-gray-200"} rounded px-3 py-2.5 text-sm focus:outline-none ${invalid ? "focus:border-red-500" : "focus:border-gold"}`;
}

function FieldError({ show, text }: { show: boolean; text: string }) {
  return show ? <span role="alert" className="block text-red-500 text-xs mt-1">{text}</span> : null;
}

export function ProductForm({ initial, onSave }: Props) {
  const { t } = useLang();
  const p = t.products;
  const { rate } = useGoldRate();
  const { data: categories } = useSWR<Category[]>("/categories", apiFetcher);
  const { data: settings } = useSWR<Settings>("/settings", apiFetcher);

  const [photos, setPhotos] = useState<Photo[]>(
    initial?.photos?.map((p: any, i: number) => ({
      url: p.url,
      isHero: p.isHero ?? i === 0,
      order: p.order ?? i,
    })) ?? [],
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [submitError, setSubmitError] = useState("");

  const { register, handleSubmit, control, setValue, formState: { isSubmitting, errors } } = useForm<FormValues>({
    defaultValues: initial
      ? {
          name_en: initial.name_en,
          name_ar: initial.name_ar,
          category: initial.category,
          category_id: initial.category_id ?? "",
          karat: initial.karat,
          weight_grams: Number(initial.weight_grams),
          margin_percent: Number(initial.margin_percent),
          making_charge: Number(initial.making_charge),
          on_hand_qty: Number(initial.on_hand_qty ?? 1),
          min_stock_qty: initial.min_stock_qty ?? null,
          has_stones: hasStones(initial),
          stone_value_usd: Number(initial.stone_value_usd ?? 0),
          stone_cost_usd: Number(initial.stone_cost_usd ?? 0),
          stone_carats: Number(initial.stone_carats ?? 0),
          stone_count: initial.stone_count ?? null,
          stone_cert: initial.stone_cert ?? "",
          stone_note: initial.stone_note ?? "",
        }
      : {
          karat: "K21",
          margin_percent: 15,
          making_charge: 25,
          weight_grams: 0,
          category_id: "",
          on_hand_qty: 1,
          min_stock_qty: null,
          has_stones: false,
          stone_value_usd: 0,
          stone_cost_usd: 0,
          stone_carats: 0,
          stone_count: null,
          stone_cert: "",
          stone_note: "",
        },
  });

  const watched = useWatch({ control });

  const markupMap = karatMarkups(settings);

  // The rate arrives as a decimal string or a number (NEX-54); read it once.
  // No readable rate means no preview at all, never a price built on zero.
  const rate24k = toFiniteNumber(rate?.rate_24k);
  const priced = rate24k !== null && watched.karat && watched.weight_grams
    ? calculatePrice({
        rate24k,
        karat: watched.karat,
        weightGrams: Number(watched.weight_grams),
        marginPercent: Number(watched.margin_percent ?? 0),
        makingCharge: Number(watched.making_charge ?? 0),
        karatMarkup: markupMap[watched.karat ?? ""] ?? 0,
        stoneValue: watched.has_stones ? Number(watched.stone_value_usd || 0) : 0,
      })
    : null;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploadError("");
    setUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const { url } = await uploadFile<{ url: string }>("/products/upload-image", fd);
        setPhotos((prev) => [
          ...prev,
          { url, isHero: prev.length === 0, order: prev.length },
        ]);
      }
    } catch (err) {
      setUploadError(errorMessage(err, p.uploadFailed));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function setHero(url: string) {
    setPhotos((prev) => prev.map((p) => ({ ...p, isHero: p.url === url })));
  }

  function removePhoto(url: string) {
    setPhotos((prev) => {
      const next = prev.filter((p) => p.url !== url).map((p, i) => ({ ...p, order: i }));
      if (next.length && !next.some((p) => p.isHero)) next[0].isHero = true;
      return next;
    });
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    if (fileRef.current) {
      fileRef.current.files = dt.files;
      fileRef.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  return (
    <div className="grid grid-cols-5 gap-6">
      <form
        onSubmit={handleSubmit(async (data) => {
          const hasStones = data.has_stones;
          const { on_hand_qty, ...rest } = data;
          setSubmitError("");
          try {
          await onSave({
            ...rest,
            // Empty min-stock field arrives as NaN — normalize to null (no alert).
            min_stock_qty:
              data.min_stock_qty == null || Number.isNaN(data.min_stock_qty)
                ? null
                : Number(data.min_stock_qty),
            ...(initial ? {} : { on_hand_qty: Number.isNaN(on_hand_qty) ? 0 : Number(on_hand_qty) }),
            // Stone fields: send typed values when has_stones is true, null when false.
            stone_value_usd: hasStones ? (Number(data.stone_value_usd) || 0) : (null as any),
            stone_cost_usd: hasStones ? (Number(data.stone_cost_usd) || 0) : (null as any),
            stone_carats: hasStones ? (Number(data.stone_carats) || 0) : (null as any),
            stone_count: hasStones
              ? (data.stone_count == null || Number.isNaN(data.stone_count) ? null : Number(data.stone_count))
              : null,
            stone_cert: hasStones ? (data.stone_cert || null as any) : (null as any),
            stone_note: hasStones ? (data.stone_note || null as any) : (null as any),
            photos,
          });
          } catch (err) {
            setSubmitError(errorMessage(err, p.saveFailed));
          }
        })}
        className="col-span-3 space-y-5"
      >
        {/* Every input sits inside its <label>: a click focuses the field and a
            screen reader names it, with no ids to keep in sync. Display-only
            values use a plain heading instead of a label with no control. */}
        {initial && (
          <div>
            <div className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.itemCode}</div>
            <div className="bg-gray-50 border border-gray-200 rounded px-3 py-2.5 text-sm font-mono text-gray-500">{initial.code}</div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.common.nameEn}</span>
            <input {...register("name_en", { validate: (v) => v.trim() !== "" })} aria-invalid={!!errors.name_en} className={inputClass(!!errors.name_en)} />
            <FieldError show={!!errors.name_en} text={t.common.required} />
          </label>
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{t.common.nameAr}</span>
            <input {...register("name_ar")} dir="rtl" className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold text-right" />
          </label>
        </div>

        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.category}</span>
          {categories?.length ? (
            <select
              {...register("category_id", { required: true })}
              aria-invalid={!!errors.category_id}
              onChange={(e) => {
                const cat = categories.find((c) => c.id === e.target.value);
                setValue("category_id", e.target.value);
                setValue("category", cat?.name_en ?? "");
              }}
              className={`${inputClass(!!errors.category_id)} bg-white`}
            >
              <option value="">{p.selectCategory}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name_en}</option>
              ))}
            </select>
          ) : (
            <input {...register("category", { validate: (v) => v.trim() !== "" })} aria-invalid={!!errors.category} placeholder={p.categoryPlaceholder} className={inputClass(!!errors.category)} />
          )}
          <input type="hidden" {...register("category")} />
          <FieldError show={!!errors.category_id || !!errors.category} text={t.common.required} />
        </label>

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="block text-xs text-gray-400 uppercase tracking-widest mb-2">{p.karat}</legend>
          <div className="flex gap-2">
            {KARATS.map((k) => (
              <label key={k} className="flex-1">
                <input type="radio" value={k} {...register("karat")} className="sr-only" />
                <span className={`block text-center py-2.5 rounded border cursor-pointer text-sm font-medium transition-colors ${watched.karat === k ? "border-gold bg-gold-light text-gold-dark" : "border-gray-200 hover:border-gray-300"}`}>
                  {KARAT_LABEL[k]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-3 gap-4">
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.weightGrams}</span>
            <input type="number" step="0.001" {...register("weight_grams", { valueAsNumber: true, validate: (v) => v > 0 })} aria-invalid={!!errors.weight_grams} className={inputClass(!!errors.weight_grams)} />
            <FieldError show={!!errors.weight_grams} text={t.common.required} />
          </label>
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.marginPct}</span>
            <input type="number" step="0.01" {...register("margin_percent", { valueAsNumber: true, validate: (v) => v >= 0 })} aria-invalid={!!errors.margin_percent} className={inputClass(!!errors.margin_percent)} />
            <FieldError show={!!errors.margin_percent} text={t.common.required} />
          </label>
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.makingUsd}</span>
            <input type="number" step="0.01" {...register("making_charge", { valueAsNumber: true, validate: (v) => v >= 0 })} aria-invalid={!!errors.making_charge} className={inputClass(!!errors.making_charge)} />
            <FieldError show={!!errors.making_charge} text={t.common.required} />
          </label>
        </div>

        {/* Stock (Phase 3 — products are stocked-by-quantity) */}
        <div className="grid grid-cols-2 gap-4">
          {initial ? (
            <div className="block">
              <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.qtyOnHand}</span>
              <div className="text-sm py-2.5">{initial.on_hand_qty}</div>
              <span className="block text-xs text-gray-400">{p.qtyEditHint}</span>
            </div>
          ) : (
            <label className="block">
              <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.qtyOnHand}</span>
              <input type="number" step="1" min="0" {...register("on_hand_qty", { valueAsNumber: true })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
            </label>
          )}
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.lowStockAlert}</span>
            <input type="number" step="1" min="0" placeholder={p.noAlert} {...register("min_stock_qty", { valueAsNumber: true })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
          </label>
        </div>

        {/* Diamond / stone fields */}
        <div className="border border-gray-200 rounded-lg p-4 space-y-4">
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              {...register("has_stones")}
              className="h-4 w-4 rounded border-gray-300 accent-gold cursor-pointer"
            />
            <span className="text-xs text-gray-500 uppercase tracking-widest font-medium">{p.hasStones}</span>
          </label>

          {watched.has_stones && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.stoneValue}</span>
                  <input type="number" step="0.01" min="0" {...register("stone_value_usd", { valueAsNumber: true })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
                </label>
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.stoneCost}</span>
                  <input type="number" step="0.01" min="0" {...register("stone_cost_usd", { valueAsNumber: true })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.carats}</span>
                  <input type="number" step="0.01" min="0" {...register("stone_carats", { valueAsNumber: true })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
                </label>
                <label className="block">
                  <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.stoneCount}</span>
                  <input type="number" step="1" min="0" placeholder={t.common.optional} {...register("stone_count", { valueAsNumber: true })} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
                </label>
              </div>
              <label className="block">
                <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.certificate}</span>
                <input type="text" placeholder={p.certPlaceholder} {...register("stone_cert")} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
              </label>
              <label className="block">
                <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{p.stoneNote}</span>
                <input type="text" placeholder={p.notePlaceholder} {...register("stone_note")} className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold" />
              </label>
            </div>
          )}
        </div>

        {/* Image upload */}
        <div>
          <div className="block text-xs text-gray-400 uppercase tracking-widest mb-2">{p.productImages}</div>

          {/* Drop zone — a real button, so it is reachable by keyboard too. */}
          <button
            type="button"
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => fileRef.current?.click()}
            className="w-full border-2 border-dashed border-gray-200 rounded-lg p-6 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-gold hover:bg-gold/5 transition-colors"
          >
            {uploading ? (
              <Loader2 className="w-6 h-6 text-gold animate-spin" aria-hidden />
            ) : (
              <ImagePlus className="w-6 h-6 text-gray-300" aria-hidden />
            )}
            <span className="text-xs text-gray-400">
              {uploading ? p.uploading : p.dropHint}
            </span>
            <span className="text-[10px] text-gray-300">{p.fileHint}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            aria-label={p.productImages}
            onChange={handleFileChange}
          />
          {uploadError && <p role="alert" className="text-red-500 text-xs mt-1">{uploadError}</p>}

          {/* Photo grid */}
          {photos.length > 0 && (
            <div className="grid grid-cols-4 gap-2 mt-3">
              {photos.map((photo) => (
                <div key={photo.url} className="relative group rounded-lg overflow-hidden aspect-square bg-gray-100">
                  {/* eslint-disable-next-line @next/next/no-img-element -- R2 URL, served as-is */}
                  <img src={photo.url} alt="" className="w-full h-full object-cover" />
                  {photo.isHero && (
                    <div className="absolute top-1 left-1 bg-gold text-white text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                      <Star className="w-2.5 h-2.5" aria-hidden /> {p.hero}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    {!photo.isHero && (
                      <button
                        type="button"
                        onClick={() => setHero(photo.url)}
                        title={p.setAsHero}
                        aria-label={p.setAsHero}
                        className="bg-gold text-white rounded p-1"
                      >
                        <Star className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.url)}
                      title={p.removePhoto}
                      aria-label={p.removePhoto}
                      className="bg-red-500 text-white rounded p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {submitError && <p role="alert" className="text-red-500 text-sm">{submitError}</p>}
        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={isSubmitting || uploading} className="bg-gold hover:bg-gold-dark text-white px-6 py-2.5 rounded text-sm font-medium disabled:opacity-60 transition-colors">
            {isSubmitting ? p.saving : p.saveProduct}
          </button>
        </div>
      </form>

      {/* Live preview */}
      <div className="col-span-2">
        <div className="bg-admin-sidebar rounded-lg p-6 space-y-4 sticky top-0">
          <div className="flex items-center justify-between">
            <span className="text-white/40 text-xs uppercase tracking-widest">{p.livePreview}</span>
            {watched.karat && <span className="bg-gold/20 text-gold text-[10px] font-bold tracking-wider px-2 py-0.5 rounded">{KARAT_LABEL[watched.karat]}</span>}
          </div>

          {/* Hero image preview */}
          {photos.find((photo) => photo.isHero) ? (
            // eslint-disable-next-line @next/next/no-img-element -- R2 URL, served as-is
            <img
              src={photos.find((photo) => photo.isHero)!.url}
              alt={p.hero}
              className="w-full aspect-square object-cover rounded-lg"
            />
          ) : (
            <div className="w-full aspect-square bg-white/5 rounded-lg flex items-center justify-center">
              <ImagePlus className="w-8 h-8 text-white/10" aria-hidden />
            </div>
          )}

          <div>
            <div className="text-white/60 text-sm">{watched.name_en || p.productName}</div>
            {watched.name_ar && <div className="text-white/40 text-sm mt-0.5" dir="rtl">{watched.name_ar}</div>}
          </div>
          {priced && (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-white/40">
                <span>{p.marketRate24k}</span>
                <span>{formatUSD(rate24k)}{p.perGram}</span>
              </div>
              <div className="flex justify-between text-white/40">
                <span>{p.purityRate} ({KARAT_LABEL[watched.karat ?? ""] ?? ""})</span>
                <span>{formatUSD(priced.purityRate)}{p.perGram}</span>
              </div>
              {(markupMap[watched.karat ?? ""] ?? 0) > 0 && (
                <div className="flex justify-between text-gold/60">
                  <span>{p.markup}</span>
                  <span>+{formatUSD(markupMap[watched.karat ?? ""] ?? 0)}{p.perGram}</span>
                </div>
              )}
              {(markupMap[watched.karat ?? ""] ?? 0) > 0 && (
                <div className="flex justify-between text-white/60">
                  <span>{p.effectiveRate}</span>
                  <span>{formatUSD(priced.effectiveRate)}{p.perGram}</span>
                </div>
              )}
              <div className="flex justify-between text-white/40">
                <span>{p.metalValue}</span>
                <span>{formatUSD(priced.metalValue)}</span>
              </div>
              <div className="flex justify-between text-white/40">
                <span>{p.margin} {watched.margin_percent}%</span>
                <span>+{formatUSD(priced.marginAmount)}</span>
              </div>
              <div className="flex justify-between text-white/40">
                <span>{p.makingCharge}</span>
                <span>+{formatUSD(Number(watched.making_charge ?? 0))}</span>
              </div>
              {priced.stoneValue > 0 && (
                <div className="flex justify-between text-white/40">
                  <span>{p.stones}</span>
                  <span>+{formatUSD(priced.stoneValue)}</span>
                </div>
              )}
              <div className="border-t border-white/10 pt-2 flex justify-between text-gold font-serif text-lg font-bold">
                <span>{p.retailPrice}</span>
                <span>{formatUSD(priced.finalPrice)}</span>
              </div>
            </div>
          )}
          {!priced && <div className="text-white/20 text-xs">{p.previewHint}</div>}
        </div>
      </div>
    </div>
  );
}

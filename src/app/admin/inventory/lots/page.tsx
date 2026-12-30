"use client";
import { useState } from "react";
import useSWR from "swr";
import { Plus, Sliders, Undo2, History } from "lucide-react";
import { apiFetcher, api, errorMessage } from "@/lib/api-client";
import { ErrorRow, ErrorState } from "@/components/ui/error-state";
import { formatGrams, formatUSD, KARATS } from "@/lib/utils";
import { useFormat } from "@/hooks/useFormat";
import { CardSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { Ltr } from "@/components/shared/Ltr";
import { useLang } from "@/context/LanguageContext";
import type {
  Karat,
  Lot,
  LotListResponse,
  LotTotalsResponse,
  LotSource,
  AdjustmentReason,
} from "@/types/api";

const REASONS: AdjustmentReason[] = ["LOSS", "THEFT", "GIFT", "SAMPLE", "CORRECTION"];

export default function LotsPage() {
  const { t } = useLang();
  const l = t.lots;
  const { formatDate } = useFormat();
  const [karatFilter, setKaratFilter] = useState<string>("");
  const [includeDepleted, setIncludeDepleted] = useState(false);

  const listParams = new URLSearchParams({ page: "1", page_size: "50" });
  if (karatFilter) listParams.set("karat", karatFilter);
  if (includeDepleted) listParams.set("include_depleted", "true");

  const { data, error: loadError, isValidating, mutate } = useSWR<LotListResponse>(
    `/lots?${listParams}`,
    apiFetcher,
  );
  const { data: totals, error: totalsError, mutate: mutateTotals } = useSWR<LotTotalsResponse>(
    "/lots/totals",
    apiFetcher,
  );

  const [showForm, setShowForm] = useState(false);
  const [adjustLot, setAdjustLot] = useState<Lot | null>(null);
  const [undoLot, setUndoLot] = useState<Lot | null>(null);

  async function refreshAll() {
    await Promise.all([mutate(), mutateTotals()]);
  }

  return (
    <div className="space-y-5">
      {/* Per-karat pool totals */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {totalsError && !totals ? (
          <ErrorState className="col-span-full" error={totalsError} onRetry={() => mutateTotals()} />
        ) : KARATS.map((k) => {
          if (!totals) return <CardSkeleton key={k} />;
          const row = totals.by_karat.find((r) => r.karat === k);
          return (
            <div
              key={k}
              className="bg-white border border-gray-100 rounded-lg p-4 shadow-sm"
            >
              <div className="text-xs text-gray-400 uppercase tracking-widest mb-1">
                {l.poolTitle(k)}
              </div>
              <div className="text-2xl font-semibold text-gray-800">
                {/* A number and its unit read left-to-right in both languages:
                    isolated, so the gap stays between them. */}
                <Ltr>
                  {row ? formatGrams(row.total_remaining_grams) : "0.000"}
                  <span className="text-sm text-gray-400 ms-1">g</span>
                </Ltr>
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {l.lotCount(row ? row.lot_count : 0)}
                {row && Number(row.cost_basis_remaining_usd) > 0 && (
                  <span className="ms-2 text-gray-400">
                    · <Ltr>{formatUSD(row.cost_basis_remaining_usd)}</Ltr>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters + Add */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <select
            value={karatFilter}
            onChange={(e) => setKaratFilter(e.target.value)}
            aria-label={l.filterByKarat}
            className="border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-gold"
          >
            <option value="">{l.allKarats}</option>
            {KARATS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input
              type="checkbox"
              checked={includeDepleted}
              onChange={(e) => setIncludeDepleted(e.target.checked)}
              className="rounded border-gray-300"
            />
            {l.includeDepleted}
          </label>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 px-4 py-2 bg-gold hover:bg-gold-dark text-white text-sm rounded transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden />
          {l.newLot}
        </button>
      </div>

      {showForm && (
        <NewLotForm
          onCancel={() => setShowForm(false)}
          onCreated={async () => {
            setShowForm(false);
            await refreshAll();
          }}
        />
      )}

      {/* Lot list */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="text-start px-4 py-3 text-xs text-gray-400 uppercase tracking-widest font-medium">
                {l.karat}
              </th>
              <th className="text-start px-4 py-3 text-xs text-gray-400 uppercase tracking-widest font-medium">
                {l.remainingOriginal}
              </th>
              <th className="text-start px-4 py-3 text-xs text-gray-400 uppercase tracking-widest font-medium">
                {l.source}
              </th>
              <th className="text-start px-4 py-3 text-xs text-gray-400 uppercase tracking-widest font-medium">
                {l.costBasis}
              </th>
              <th className="text-start px-4 py-3 text-xs text-gray-400 uppercase tracking-widest font-medium">
                {l.acquired}
              </th>
              <th className="text-start px-4 py-3 text-xs text-gray-400 uppercase tracking-widest font-medium">
                {t.common.status}
              </th>
              <th className="px-4 py-3" aria-label={t.common.actions} />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loadError && !data ? (
              <ErrorRow cols={7} error={loadError} onRetry={() => mutate()} retrying={isValidating} />
            ) : !data ? (
              <TableSkeleton cols={7} />
            ) : !data.items.length ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-gray-400 text-sm">
                  {l.empty(karatFilter)}
                </td>
              </tr>
            ) : (
              data.items.map((lot) => (
                <tr key={lot.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3">
                    <span className="inline-block px-2 py-0.5 rounded bg-gold/10 text-gold text-xs font-medium">
                      {lot.karat}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    <span className="text-gray-800">
                      {formatGrams(lot.weight_remaining_grams)}g
                    </span>
                    <span className="text-gray-400">
                      {" "}/ {formatGrams(lot.weight_grams)}g
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    {lot.label && <div className="text-sm text-gray-800">{lot.label}</div>}
                    {l.sources[lot.source]}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    {formatUSD(Number(lot.cost_basis_usd))}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {formatDate(lot.acquired_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        lot.is_depleted
                          ? "bg-gray-100 text-gray-500"
                          : "bg-green-50 text-green-700"
                      }`}
                    >
                      {lot.is_depleted ? l.depleted : l.active}
                    </span>
                  </td>
                  <td className="px-4 py-3"><div className="flex items-center gap-3">
                    {/* The API sends Decimals as strings ("9.600"): compare numbers. */}
                    {lot.source === "MELT" && !lot.is_depleted && Number(lot.weight_remaining_grams) === Number(lot.weight_grams) && (
                      <button
                        onClick={() => setUndoLot(lot)}
                        className="text-gray-400 hover:text-gold transition-colors"
                        title={l.undoMeltTitle}
                        aria-label={l.undoMeltLot(lot.karat, lot.id.slice(0, 8))}
                      >
                        <Undo2 className="w-4 h-4" aria-hidden />
                      </button>
                    )}
                    <button
                      onClick={() => setAdjustLot(lot)}
                      disabled={lot.is_depleted}
                      className="text-gray-400 hover:text-gold disabled:opacity-40 transition-colors"
                      title={l.manualAdjustment}
                      aria-label={l.adjustLot(lot.karat, lot.id.slice(0, 8))}
                    >
                      <Sliders className="w-4 h-4" aria-hidden />
                    </button>
                  </div></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {adjustLot && (
        <AdjustLotDialog
          lot={adjustLot}
          onClose={() => setAdjustLot(null)}
          onAdjusted={async () => {
            setAdjustLot(null);
            await refreshAll();
          }}
        />
      )}
      {undoLot && (
        <UndoMeltDialog
          lot={undoLot}
          onClose={() => setUndoLot(null)}
          onUndone={async () => {
            setUndoLot(null);
            await refreshAll();
          }}
        />
      )}
    </div>
  );
}

// ── Undo melt dialog ──────────────────────────────────────────────────────────

function UndoMeltDialog({
  lot,
  onClose,
  onUndone,
}: {
  lot: Lot;
  onClose: () => void;
  onUndone: () => void | Promise<void>;
}) {
  const { t } = useLang();
  const l = t.lots;
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = reason.trim();

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/melts/${lot.id}/undo`, { reason: trimmed });
      await onUndone();
    } catch (err) {
      setError(errorMessage(err, l.undoFailed));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-5 space-y-4">
        <div>
          <div className="text-sm font-medium text-gray-800">{l.undoMeltTitle}</div>
          <div className="text-xs text-gray-500 mt-0.5">{l.undoMeltHint}</div>
        </div>
        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">{l.reason}</span>
          <input
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          />
        </label>
        {error && <div role="alert" className="text-xs text-red-600">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 border border-gray-200 text-sm rounded hover:bg-gray-50 transition-colors"
          >
            {t.common.cancel}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || trimmed.length < 3}
            className="px-4 py-2 bg-gold hover:bg-gold-dark text-white text-sm rounded disabled:opacity-60 transition-colors"
          >
            {saving ? l.saving : l.undoConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── New lot form ───────────────────────────────────────────────────────────────

function NewLotForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: () => void | Promise<void>;
}) {
  const { t } = useLang();
  const l = t.lots;
  const [karat, setKarat] = useState<Karat>("K21");
  const [weight, setWeight] = useState("");
  const [source, setSource] = useState<LotSource>("SEED");
  const [costBasis, setCostBasis] = useState("");
  const [notes, setNotes] = useState("");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await api.post("/lots", {
        karat,
        weight_grams: weight,
        source,
        cost_basis_usd: costBasis || "0",
        notes: notes || null,
        label: label || null,
      });
      await onCreated();
    } catch (err) {
      setError(errorMessage(err, l.createFailed));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-5 space-y-4">
      <div className="text-sm font-medium text-gray-700">{l.newLotTitle}</div>
      {/* Every input sits inside its <label> (NEX-64): a click focuses the field
          and a screen reader names it, with no ids to keep in sync. */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
            {l.karat}
          </span>
          <select
            value={karat}
            onChange={(e) => setKarat(e.target.value as Karat)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          >
            {KARATS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
            {l.weightG}
          </span>
          <input
            type="number"
            step="0.001"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          />
        </label>
        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
            {l.source}
          </span>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as LotSource)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          >
            <option value="SEED">{l.sources.SEED}</option>
            <option value="ADJUSTMENT">{l.sources.ADJUSTMENT}</option>
          </select>
        </label>
        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
            {l.costBasisUsd}
          </span>
          <input
            type="number"
            step="0.01"
            value={costBasis}
            onChange={(e) => setCostBasis(e.target.value)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
          />
        </label>
      </div>
      <label className="block">
        <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
          {l.lotName}
        </span>
        <input
          value={label}
          maxLength={80}
          placeholder={l.lotNamePlaceholder}
          onChange={(e) => setLabel(e.target.value)}
          className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
        />
      </label>
      <label className="block">
        <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
          {l.notesOptional}
        </span>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
        />
      </label>
      {error && <div role="alert" className="text-xs text-red-600">{error}</div>}
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving || !weight}
          className="px-4 py-2 bg-gold hover:bg-gold-dark text-white text-sm rounded disabled:opacity-60 transition-colors"
        >
          {saving ? l.saving : l.createLot}
        </button>
        <button
          onClick={onCancel}
          className="px-4 py-2 border border-gray-200 text-sm rounded hover:bg-gray-50 transition-colors"
        >
          {t.common.cancel}
        </button>
      </div>
      <p className="text-xs text-gray-400">{l.autoLotsHint}</p>
    </div>
  );
}

// ── Adjust dialog ──────────────────────────────────────────────────────────────

function AdjustLotDialog({
  lot,
  onClose,
  onAdjusted,
}: {
  lot: Lot;
  onClose: () => void;
  onAdjusted: () => void | Promise<void>;
}) {
  const { t } = useLang();
  const l = t.lots;
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState<AdjustmentReason>("CORRECTION");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await api.post("/adjustments", {
        target_type: "LOT",
        target_id: lot.id,
        delta,
        reason,
        notes,
      });
      await onAdjusted();
    } catch (err) {
      setError(errorMessage(err, l.adjustFailed));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-5 space-y-4">
        <div>
          <div className="text-sm font-medium text-gray-800">{l.adjustTitle}</div>
          {/* Monospace in LTR only: .font-mono is laid out left-to-right in RTL
              (globals.css), which would reverse a translated phrase. The karat
              and the weight are the machine values, and they keep it. */}
          <div className="text-xs text-gray-500 mt-0.5 ltr:font-mono">
            <Ltr className="font-mono">{lot.karat}</Ltr> · {l.remaining} <Ltr className="font-mono">{formatGrams(lot.weight_remaining_grams)}g</Ltr>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block">
              <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
                {l.deltaG}
              </span>
              <input
                type="number"
                step="0.001"
                placeholder={l.deltaPlaceholder}
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
              />
            </label>
            <p className="text-[10px] text-gray-400 mt-1">{l.deltaHint}</p>
          </div>
          <label className="block">
            <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
              {l.reason}
            </span>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as AdjustmentReason)}
              className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {l.reasons[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="block text-xs text-gray-400 uppercase tracking-widest mb-1">
            {l.notesRequired}
          </span>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full border border-gray-200 rounded px-3 py-2.5 text-sm focus:outline-none focus:border-gold"
            placeholder={l.notesPlaceholder}
          />
        </label>
        {error && <div role="alert" className="text-xs text-red-600">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-200 text-sm rounded hover:bg-gray-50 transition-colors"
          >
            {t.common.cancel}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !delta || !notes}
            className="px-4 py-2 bg-gold hover:bg-gold-dark text-white text-sm rounded disabled:opacity-60 transition-colors"
          >
            {saving ? l.saving : l.apply}
          </button>
        </div>
      </div>
    </div>
  );
}

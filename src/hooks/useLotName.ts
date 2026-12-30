"use client";
import { useLang } from "@/context/LanguageContext";
import { useFormat } from "@/hooks/useFormat";
import type { Lot } from "@/types/api";

/** How a lot is named wherever one is picked: the owner's name for it, else where it came from and when. */
export function useLotName() {
  const { t } = useLang();
  const { formatDate } = useFormat();
  return (lot: Pick<Lot, "label" | "source" | "acquired_at">) =>
    lot.label || `${t.lots.sources[lot.source]} · ${formatDate(lot.acquired_at)}`;
}

"use client";
import { useState } from "react";
import { ScanLine, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLang } from "@/context/LanguageContext";

/**
 * Why a scan did not add a line. "not-found" is a code the server does not
 * know — usually a mistyped or damaged barcode. "cannot-price" is an item
 * that exists but came back without a readable price: a data fault, which the
 * cashier cannot fix by scanning again.
 */
export type ScanErrorReason = "not-found" | "cannot-price";

interface Props {
  onScan: (code: string) => Promise<void>;
  /** The code that failed, or null. */
  scanError: string | null;
  scanErrorReason?: ScanErrorReason;
}

export function ScanPanel({ onScan, scanError, scanErrorReason = "not-found" }: Props) {
  const [manual, setManual] = useState("");
  const { t } = useLang();

  async function handleManual() {
    const code = manual.trim();
    if (!code) return;
    await onScan(code);
    setManual("");
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-pos-gray text-[10px] uppercase tracking-widest">
            {t.pos.capture}
          </p>
          <p className="text-pos-gray/60 text-[10px] uppercase tracking-widest">
            {t.pos.step01}
          </p>
        </div>

        <div
          className={`relative border rounded-xl px-6 py-10 text-center transition-colors ${
            scanError
              ? "border-red-500/60 bg-red-900/10"
              : "border-gold/30 bg-gold/5"
          }`}
        >
          {scanError ? (
            <>
              <p className="text-red-400 text-xs uppercase tracking-widest mb-2">
                {scanErrorReason === "cannot-price" ? t.pos.cannotPrice : t.pos.itemNotFound}
              </p>
              <p className="text-red-300/70 text-sm font-mono break-all">
                {scanError}
              </p>
              {scanErrorReason === "cannot-price" && (
                <p className="text-red-300 text-xs mt-2">{t.pos.cannotPriceHint}</p>
              )}
            </>
          ) : (
            <>
              <ScanLine className="w-10 h-10 mx-auto text-gold/60 mb-3" />
              <p className="text-pos-cream text-sm tracking-widest uppercase">
                {t.pos.readyToScan}
              </p>
              <p className="text-pos-gray text-xs mt-1.5">
                {t.pos.scanHint}
              </p>
            </>
          )}
        </div>
      </div>

      <div>
        <p className="text-pos-gray text-[10px] uppercase tracking-widest mb-2">
          {t.pos.manualEntry}
        </p>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-pos-gray/60 pointer-events-none" />
            <Input
              dark
              data-scan-input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleManual()}
              placeholder={t.pos.productCodePlaceholder}
              aria-label={t.pos.manualEntry}
              className="ps-9"
            />
          </div>
          <Button
            onClick={handleManual}
            disabled={!manual.trim()}
            className="shrink-0 px-5"
          >
            {t.pos.find}
          </Button>
        </div>
      </div>
    </div>
  );
}

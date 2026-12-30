"use client";
import { useEffect } from "react";

export function useScanner(onScan: (code: string) => void) {
  useEffect(() => {
    let buffer = "";
    let lastKeyTime = 0;
    const onKey = (e: KeyboardEvent) => {
      // The manual-entry box scans itself on Enter; hearing it here too added the piece twice. Any other field
      // (discount, phone) still lets a scan through, so the piece is added rather than lost.
      if ((e.target as Element | null)?.closest?.("[data-scan-input]")) return;
      const now = Date.now();
      if (now - lastKeyTime > 500) buffer = "";
      lastKeyTime = now;

      if (e.key === "Enter") {
        if (buffer.length >= 5) onScan(buffer.trim());
        buffer = "";
        return;
      }
      if (e.key.length === 1) buffer += e.key;
    };

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onScan]);
}

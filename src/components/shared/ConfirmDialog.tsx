"use client";
import { useEffect, useId, useRef } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { useFocusTrap } from "@/hooks/useFocusTrap";

interface Props {
  open: boolean;
  title: string;
  /** What will happen, in a sentence: amounts, names, consequences. */
  message?: React.ReactNode;
  /** Extra fields the action needs (a reason, …). */
  children?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** "danger" for actions that undo, cancel or cannot be taken back. */
  tone?: "default" | "danger";
  /** "dark" on the POS screens, "light" in the admin. */
  variant?: "light" | "dark";
  busy?: boolean;
  /** Label for the confirm button while `busy`. */
  busyLabel?: string;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * "Are you sure?" before any action that changes data. role="alertdialog",
 * named by its title and described by its message; Tab stays inside, Escape
 * and a click outside cancel (not while the action is running).
 *
 * Focus starts on the safe choice for a dangerous action (Cancel) and on
 * Confirm otherwise, so Enter repeats what the person just chose to do.
 */
export function ConfirmDialog({
  open, title, message, children, confirmLabel, cancelLabel, tone = "default", variant = "light",
  busy = false, busyLabel, error, onConfirm, onCancel,
}: Props) {
  const { t } = useLang();
  const titleId = useId();
  const messageId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef, open);

  useEffect(() => {
    if (!open) return;
    // A field in `children` that focused itself (autoFocus) keeps the focus.
    if (panelRef.current?.contains(document.activeElement)) return;
    (tone === "danger" || children ? cancelRef : confirmRef).current?.focus();
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  const dark = variant === "dark";
  const danger = tone === "danger";
  const Icon = danger ? AlertTriangle : HelpCircle;

  return (
    // !m-0: a page's space-y-* column gives its children a top margin, which pushed the backdrop off the top edge.
    <div className="fixed inset-0 !m-0 z-[60] flex items-center justify-center p-4">
      <div role="presentation" className={cn("absolute inset-0", dark ? "bg-black/70" : "bg-black/40")} onClick={() => !busy && onCancel()} />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        tabIndex={-1}
        className={cn(
          "relative w-full max-w-sm rounded-xl shadow-2xl p-6 space-y-4 focus:outline-none",
          dark ? "bg-pos-bg border border-white/10 text-pos-cream" : "bg-white text-gray-800",
        )}
      >
        <div className="flex items-start gap-3">
          <div className={cn(
            "shrink-0 w-10 h-10 rounded-full flex items-center justify-center",
            danger ? (dark ? "bg-red-500/15 text-red-300" : "bg-red-50 text-red-500") : (dark ? "bg-gold/15 text-gold" : "bg-gold/10 text-gold"),
          )}>
            <Icon className="w-5 h-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className={cn("font-semibold text-sm", dark ? "text-pos-cream" : "text-gray-800")}>{title}</h2>
            {message && (
              <div id={messageId} className={cn("text-xs mt-1 leading-relaxed", dark ? "text-pos-gray" : "text-gray-500")}>{message}</div>
            )}
          </div>
        </div>

        {children}

        {error && (
          <p role="alert" className={cn("text-xs rounded p-2.5 border", dark ? "text-red-300 bg-red-500/10 border-red-500/30" : "text-red-700 bg-red-50 border-red-200")}>
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <button
            ref={cancelRef}
            onClick={onCancel}
            disabled={busy}
            className={cn(
              "flex-1 py-2.5 rounded text-xs border disabled:opacity-50",
              dark ? "border-white/15 text-pos-gray hover:text-pos-cream hover:border-white/30" : "border-gray-200 text-gray-600 hover:bg-gray-50",
            )}
          >
            {cancelLabel ?? t.common.cancel}
          </button>
          <button
            ref={confirmRef}
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              "flex-1 py-2.5 rounded text-xs font-semibold disabled:opacity-50",
              danger ? "bg-red-600 text-white hover:bg-red-700" : dark ? "bg-gold text-pos-bg hover:bg-gold/90" : "bg-gold text-white hover:bg-gold-dark",
            )}
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";
import { useEffect } from "react";

const BURST_GAP_MS = 500; // a longer pause ends a burst: the next key starts a new code
const SCANNER_GAP_MS = 50; // in a text field: USB scanners send a character every 1–30 ms; people rarely sustain under 50 ms
const MIN_CODE_LENGTH = 5;

type Field = HTMLInputElement | HTMLTextAreaElement;
const TEXT_FIELD = "textarea, input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=range], [type=file], [type=color])";

/** The text field a key would type into; null when the key types nothing. */
function fieldOf(target: Element | null): Field | null {
  return target?.matches?.(TEXT_FIELD) && !(target as Field).readOnly ? (target as Field) : null;
}

/** Type `text` at the caret, as the browser would have. */
function typeInto(field: Field, text: string) {
  // execCommand is deprecated, but it alone knows the caret of a number or email field, and it keeps undo.
  if (document.activeElement === field && document.execCommand?.("insertText", false, text)) return;
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  const value = field.value.slice(0, start) + text + field.value.slice(end);
  // The prototype's setter: React ignores an input event whose value was set through its own.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, value);
  if (field.selectionStart !== null) field.setSelectionRange(start + text.length, start + text.length);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * A barcode scanner is a keyboard: a fast burst of characters, then Enter. Characters aimed at a text
 * field are held while they arrive at scanner speed. A scan never reaches the field; anything else is typed into it.
 */
export function useScanner(onScan: (code: string) => void) {
  useEffect(() => {
    let buffer = "";
    let lastKeyTime = 0;
    let held: { field: Field; text: string } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    /** Human typing after all: put the held characters where they were going. */
    const release = () => {
      clearTimeout(timer);
      const typed = held;
      held = null;
      buffer = "";
      if (typed) typeInto(typed.field, typed.text);
    };

    const onEnter = (e: KeyboardEvent) => {
      const code = buffer.trim();
      if (buffer.length < MIN_CODE_LENGTH) return release();
      e.preventDefault();
      clearTimeout(timer);
      held = null;
      buffer = "";
      onScan(code);
    };

    const onCharacter = (e: KeyboardEvent) => {
      const field = fieldOf(e.target as Element | null);
      if (held && held.field !== field) release();
      buffer += e.key;
      if (!field) return;
      e.preventDefault();
      held = { field, text: (held?.text ?? "") + e.key };
      clearTimeout(timer);
      // The second, empty wait lets keys that queued up while the page was busy arrive first.
      timer = setTimeout(() => { timer = setTimeout(release); }, SCANNER_GAP_MS);
    };

    const onKey = (e: KeyboardEvent) => {
      // The manual-entry box scans itself on Enter; hearing it here too added the piece twice. Any other field
      // (discount, phone) still lets a scan through, so the piece is added rather than lost.
      if ((e.target as Element | null)?.closest?.("[data-scan-input]")) return;
      // An accent or input method being composed belongs to the browser.
      if (e.isComposing || e.key === "Dead" || e.key === "Process") {
        if (held) release();
        return;
      }
      // When the key was pressed, not when it is handled: a busy page handles a scan's keys late.
      const now = e.timeStamp;
      const gap = now - lastKeyTime;
      if (gap > BURST_GAP_MS || (held && gap >= SCANNER_GAP_MS)) release();
      lastKeyTime = now;

      if (e.key === "Enter") return onEnter(e);
      if (e.key === "Shift" || e.key === "CapsLock") return; // a scanner sends these for capitals
      // Tab, Backspace, arrows and shortcuts act on the field as the person sees it: characters first.
      const shortcut = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (e.key.length === 1 && !shortcut) onCharacter(e);
      else if (held) release();
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", release, true); // before the click moves the focus or the caret
    return () => {
      release();
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", release, true);
    };
  }, [onScan]);
}

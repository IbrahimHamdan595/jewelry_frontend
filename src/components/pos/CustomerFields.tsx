"use client";
import { useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { useLang } from "@/context/LanguageContext";
import type { CustomerLookup } from "@/types/api";

export interface CustomerDraft {
  name: string;
  phone: string;
  email: string;
  notes: string;
  /** Set when the customer was picked from the lookup (a returning customer). */
  match?: CustomerLookup | null;
}

export const EMPTY_CUSTOMER: CustomerDraft = { name: "", phone: "", email: "", notes: "", match: null };

/** The server's rule: a phone needs at least this many digits. */
export const MIN_PHONE_DIGITS = 6;
const LOOKUP_MIN_DIGITS = 4;

export const phoneDigits = (phone: string) => phone.replace(/\D/g, "");

/** Enough to create an order: a name and a usable phone number. */
export function customerReady(c: CustomerDraft): boolean {
  return c.name.trim().length > 0 && phoneDigits(c.phone).length >= MIN_PHONE_DIGITS;
}

/**
 * Who the customer is, captured on every order. As the phone is typed the
 * shop's customers are looked up by number; picking a match fills in the
 * name and email the shop already has. The server matches by phone anyway,
 * so a returning customer is never recorded twice.
 */
export function CustomerFields({ value, onChange }: { value: CustomerDraft; onChange: (c: CustomerDraft) => void }) {
  const { t } = useLang();
  const c = t.checkout;
  const [matches, setMatches] = useState<CustomerLookup[]>([]);
  const digits = phoneDigits(value.phone);

  useEffect(() => {
    if (value.match || digits.length < LOOKUP_MIN_DIGITS) {
      setMatches([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      api.get<CustomerLookup[]>(`/customers/lookup?phone=${encodeURIComponent(digits)}`)
        .then((rows) => { if (live) setMatches(Array.isArray(rows) ? rows : []); })
        // A failed lookup only costs the suggestion; the order still works.
        .catch(() => { if (live) setMatches([]); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [digits, value.match]);

  const set = (patch: Partial<CustomerDraft>) => onChange({ ...value, ...patch });
  const pick = (m: CustomerLookup) => {
    onChange({ ...value, name: m.name, phone: m.phone ?? value.phone, email: m.email ?? value.email, match: m });
    setMatches([]);
  };

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0 space-y-2">
      <legend className="text-pos-gray text-[10px] uppercase tracking-widest mb-1.5 block">{c.customerSection}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="sr-only">{c.customerPhone}</span>
          <Input
            dark
            type="tel"
            inputMode="tel"
            dir="ltr"
            value={value.phone}
            // A different number is a different customer: drop the match.
            onChange={(e) => set({ phone: e.target.value, match: null })}
            placeholder={`${c.customerPhone} *`}
            aria-required="true"
          />
        </label>
        <label className="block">
          <span className="sr-only">{c.customerName}</span>
          <Input
            dark
            value={value.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder={`${c.customerName} *`}
            aria-required="true"
          />
        </label>
      </div>

      {matches.length > 0 && (
        <ul className="rounded border border-white/10 divide-y divide-white/5 bg-white/5">
          {matches.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => pick(m)}
                aria-label={c.useCustomer(m.name)}
                className="w-full text-start px-3 py-2 text-xs hover:bg-white/10 flex items-center justify-between gap-2"
              >
                <span className="text-pos-cream truncate">{m.name}</span>
                <span className="text-pos-gray shrink-0"><bdi dir="ltr">{m.phone}</bdi> · {c.returningCustomer(m.paid_orders)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.match && (
        <p className="flex items-center gap-1.5 text-gold text-[11px]">
          <UserCheck className="w-3.5 h-3.5" aria-hidden /> {c.returningCustomer(value.match.paid_orders)}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="sr-only">{c.customerEmail}</span>
          <Input dark type="email" dir="ltr" value={value.email} onChange={(e) => set({ email: e.target.value })} placeholder={c.customerEmail} />
        </label>
        <label className="block">
          <span className="sr-only">{c.customerNotes}</span>
          <Input dark value={value.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={c.customerNotesPlaceholder} />
        </label>
      </div>
    </fieldset>
  );
}

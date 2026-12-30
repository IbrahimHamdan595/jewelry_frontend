import { errorMessage } from "@/lib/api-client";
import type { Translations } from "@/i18n/en";

// The backend's own sentences (core/orders.ts), whole, so a reworded one falls through and is shown as sent.
const PRICED_ON_OLD_DAY = /^This order was priced on (\S+) and gold has moved since\. Cancel it and ring it again at today's price\.$/;
const TOTAL_CHANGED = /^The price changed while you were checking out: the screen showed (\S+), today's price is (\S+)\. Refresh and confirm again\.$/;

/** errorMessage, with the two order refusals the till meets worded in the interface language. */
export function refusalMessage(err: unknown, fallback: string, t: Translations): string {
  const message = errorMessage(err, fallback);
  const priced = PRICED_ON_OLD_DAY.exec(message);
  if (priced) return t.cashier.pricedOnOldDay(priced[1]);
  const changed = TOTAL_CHANGED.exec(message);
  if (changed) return t.checkout.totalChanged(changed[1], changed[2]);
  return message;
}

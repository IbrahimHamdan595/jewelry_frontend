import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api-client";
import { refusalMessage } from "@/lib/refusals";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

// Word for word what the backend sends (core/orders.ts).
const PRICED = "This order was priced on 2026-12-29 and gold has moved since. Cancel it and ring it again at today's price.";
const CHANGED = "The price changed while you were checking out: the screen showed 609.05, today's price is 639.64. Refresh and confirm again.";

describe("refusalMessage", () => {
  it.each([PRICED, CHANGED])("English shows the server's own words: %s", (detail) => {
    expect(refusalMessage(new ApiError(409, detail), "failed", en)).toBe(detail);
  });

  it("Arabic keeps the date and the two totals, in their order", () => {
    expect(refusalMessage(new ApiError(409, PRICED), "failed", ar)).toBe(ar.cashier.pricedOnOldDay("2026-12-29"));
    expect(refusalMessage(new ApiError(409, CHANGED), "failed", ar)).toBe(ar.checkout.totalChanged("609.05", "639.64"));
  });

  it("any other sentence is shown as it is, and no sentence at all is the fallback", () => {
    expect(refusalMessage(new ApiError(409, "Only pending orders can be paid"), "failed", ar)).toBe("Only pending orders can be paid");
    expect(refusalMessage(new ApiError(500, undefined), "failed", ar)).toBe("failed");
  });
});

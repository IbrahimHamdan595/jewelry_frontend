import { describe, it, expect } from "vitest";
import { calculatePrice, round2 } from "@/lib/utils";

// Each case is one where Math.round on floats disagreed with the backend's Decimal (checked with decimal.js).
describe("round2: cents the way the backend rounds them", () => {
  it("VAT and discount are half-even, as the order totals are", () => {
    expect(round2(1001.5 * 11 / 100, "even")).toBe(110.16); // 110.165 → .16 (Math.round said .17)
    expect(round2(1234.5 * 5 / 100, "even")).toBe(61.72); // 61.725 → .72
    expect(round2(0.125, "even")).toBe(0.12);
    expect(round2(0.135, "even")).toBe(0.14);
    expect(round2(2.5, "even")).toBe(2.5);
  });

  it("prices are half-up, and float noise does not tip them", () => {
    expect(round2(0.125, "up")).toBe(0.13);
    expect(round2(1.005, "up")).toBe(1.01); // 1.005 is 1.00499999… as a float
    expect(round2(-0.125, "up")).toBe(-0.13);
  });

  it("calculatePrice matches the POS lookup: rate 66.05, K21, 7.20 g → 416.12", () => {
    expect(calculatePrice({ rate24k: 66.05, karat: "K21", weightGrams: 7.2, marginPercent: 0, makingCharge: 0 }).finalPrice).toBe(416.12);
  });
});

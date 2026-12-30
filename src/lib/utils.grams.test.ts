import { describe, it, expect } from "vitest";
import { formatGrams, KARATS } from "@/lib/utils";

describe("formatGrams (audit #18)", () => {
  it("three decimals, en-US separators; strings and numbers; missing is a dash", () => {
    expect(formatGrams("1234.5")).toBe("1,234.500");
    expect(formatGrams(0.1235)).toBe("0.124");
    expect(formatGrams(null)).toBe("—");
  });
  it("KARATS lists 22K", () => expect(KARATS).toEqual(["K18", "K21", "K22", "K24"]));
});

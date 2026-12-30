import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import StockSummaryPage from "@/app/admin/inventory/summary/page";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";
import type { HoldingItem } from "@/types/api";

const swr = vi.hoisted(() => ({ byKey: {} as Record<string, unknown>, error: undefined as unknown }));
vi.mock("swr", () => ({ default: (key: string) => ({ data: swr.byKey[key], error: swr.error, isValidating: false, mutate: vi.fn() }) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn() }));

const row = (over: Partial<HoldingItem>): HoldingItem => ({
  source: "products", karat: "K21", group_en: null, group_ar: null, id: Math.random().toString(36),
  code: null, name_en: null, name_ar: null, qty: null, grams: "0.000", ...over,
});
// The shape GET /inventory/holdings answers: ordered by karat, source, group, name.
const items: HoldingItem[] = [
  row({ karat: "K18", group_en: "Chains", name_en: "Chain", code: "P-3", qty: 2, grams: "20.000" }),
  row({ group_en: "Rings", group_ar: "خواتم", name_en: "Ring A", name_ar: "خاتم أ", code: "P-1", qty: 50, grams: "175.000" }),
  row({ group_en: "Rings", group_ar: "خواتم", name_en: "Ring B", code: "P-2", qty: 5, grams: "20.000" }),
  row({ group_en: "Earrings", group_ar: "حلق", name_en: "Hoops", code: "P-4", qty: 10, grams: "30.000" }),
  row({ source: "coins", name_en: "Lira", code: "C-1", qty: 3, grams: "24.000" }),
  row({ source: "used", name_en: "Walk-in", qty: 1, grams: "6.000" }),
  row({ source: "lots", karat: "K24", name_en: null, grams: "15.000" }),
];
const zakat = { holdings: { by_karat: [], total_au_grams: "232.380" }, total_au_value_usd: "26463.43", gold_rate_is_stale: false };

const renderIn = (lang: "en" | "ar") => render(<LanguageProvider initialLang={lang}><StockSummaryPage /></LanguageProvider>);
const karatButton = (name: RegExp) => screen.getByRole("button", { name });
const detail = () => screen.getByRole("region");
const groupRow = (name: string) => within(detail()).getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const cells = (tr: HTMLElement) => within(tr).getAllByRole("cell").map((c) => c.textContent);

describe("inventory summary: each karat, and what is in it", () => {
  beforeEach(() => { swr.byKey = { "/inventory/holdings": { items }, "/zakat": zakat }; swr.error = undefined; });

  it("one card per karat with its weight and piece count", () => {
    renderIn("en");
    expect(karatButton(/^18K/)).toHaveTextContent("20.000 g2 pieces");
    expect(karatButton(/^21K/)).toHaveTextContent("255.000 g69 pieces");
    expect(karatButton(/^22K/)).toHaveTextContent("0.000 g0 pieces");
    expect(karatButton(/^24K/)).toHaveTextContent("15.000 g0 pieces");
  });

  it("opens on the first karat with stock; tapping a karat shows its pieces grouped by category and kind", () => {
    renderIn("en");
    expect(karatButton(/^18K/)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(karatButton(/^21K/));
    expect(karatButton(/^21K/)).toHaveAttribute("aria-pressed", "true");
    expect(within(detail()).getByRole("heading")).toHaveTextContent(en.stockSummary.karatTitle("21"));
    const s = en.stockSummary;
    expect(cells(groupRow("Rings"))).toEqual(["55", "195.000"]);
    expect(cells(groupRow("Earrings"))).toEqual(["10", "30.000"]);
    expect(cells(groupRow(s.groups.coins))).toEqual(["3", "24.000"]);
    expect(cells(groupRow(s.groups.used))).toEqual(["1", "6.000"]);
    expect(cells(groupRow("Ring A"))).toEqual(["P-1", "50", "175.000"]);
  });

  it("a lot has no piece count and an unnamed one says so", () => {
    renderIn("en");
    fireEvent.click(karatButton(/^24K/));
    expect(cells(groupRow(en.stockSummary.groups.lots))).toEqual(["", "15.000"]);
    expect(cells(groupRow(en.stockSummary.unnamedLot))).toEqual(["", "—", "15.000"]);
  });

  it("an empty karat says it is empty", () => {
    renderIn("en");
    fireEvent.click(karatButton(/^22K/));
    expect(within(detail()).getByText(en.stockSummary.emptyKarat)).toBeInTheDocument();
  });

  it("keeps the 24K total as one line", () => {
    renderIn("en");
    expect(screen.getByText(/232\.380/)).toBeInTheDocument();
    expect(screen.getByText("$26,463.43")).toBeInTheDocument();
  });

  it("says so when there is nothing in stock", () => {
    swr.byKey["/inventory/holdings"] = { items: [] };
    renderIn("en");
    expect(screen.getByText(en.stockSummary.empty)).toBeInTheDocument();
  });

  it("renders in Arabic with Arabic category and item names", () => {
    renderIn("ar");
    fireEvent.click(karatButton(/^21K/));
    expect(groupRow("خواتم")).toBeInTheDocument();
    expect(groupRow("خاتم أ")).toBeInTheDocument();
    expect(groupRow("Ring B")).toBeInTheDocument(); // no Arabic name: falls back to English
    expect(screen.getByRole("heading", { name: ar.stockSummary.title })).toBeInTheDocument();
    expect(screen.queryByText(en.stockSummary.title)).toBeNull();
  });
});

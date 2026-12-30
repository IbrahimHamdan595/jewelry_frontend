import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ProductsPage from "@/app/admin/products/page";
import { LanguageProvider } from "@/context/LanguageContext";
import ar from "@/i18n/ar";
import en from "@/i18n/en";
import { api as apiMock, ApiError } from "@/lib/api-client";
import { calculatePrice } from "@/lib/utils";

const product = (over: Record<string, unknown>) => ({
  id: "p1", code: "RNG-0042", name_en: "Twisted Ring", name_ar: "خاتم مجدول", category: "Rings", category_id: "c1",
  karat: "K21", weight_grams: 4.25, margin_percent: 10, making_charge: 15, photos: [], is_active: true,
  on_hand_qty: 1, min_stock_qty: 2, is_used: true, cost_basis_usd: null, status: "RESERVED",
  source_ref_type: null, source_ref_id: null, stone_value_usd: 120, stone_cost_usd: null, stone_carats: null,
  stone_count: null, stone_cert: null, stone_note: null, created_at: "2026-09-05T10:00:00Z", updated_at: "2026-09-05T10:00:00Z", ...over,
});
const list = { items: [product({}), product({ id: "p2", code: "BRC-0007", name_en: "Rope Bracelet", is_active: false, is_used: false, status: "AVAILABLE", stone_value_usd: null, on_hand_qty: 5, min_stock_qty: null })], total: 45, page: 1, page_size: 20 };
const mutate = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => ({ value: { markup_k18: 0, markup_k21: 0, markup_k24: 0 } }));
vi.mock("swr", () => ({
  default: (key: string) => ({ data: key === "/categories" ? [{ id: "c1", name_en: "Rings", name_ar: "خواتم" }] : key === "/settings" ? settings.value : key?.startsWith("/products") ? list : undefined, error: undefined, isLoading: false, isValidating: false, mutate }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/admin/products" }));
const gold = vi.hoisted(() => ({ rate: { rate_24k: 100 } as unknown }));
vi.mock("@/hooks/useGoldRate", () => ({ useGoldRate: () => ({ rate: gold.rate }) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn(), api: { patch: vi.fn(), delete: vi.fn(), post: vi.fn() } }));

// Database values: product names and codes, and the category name.
const DATA = ["Twisted Ring", "Rope Bracelet", "RNG-0042", "BRC-0007", "Rings"];

/** Text a user reads or a screen reader announces, minus the given data values. */
function englishLeft(root: HTMLElement): string[] {
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) found.push(walker.currentNode.textContent ?? "");
  root.querySelectorAll("[placeholder],[title],[aria-label],[alt]").forEach((el) => {
    for (const attr of ["placeholder", "title", "aria-label", "alt"]) found.push(el.getAttribute(attr) ?? "");
  });
  return found
    .map((text) => DATA.reduce((rest, value) => rest.split(value).join(""), text).trim())
    .filter((text) => /[A-Za-z]{2,}/.test(text));
}

/** globals.css lays .font-mono out left-to-right in RTL: fine for codes, wrong for Arabic words. */
function arabicInMono(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll(".font-mono")).map((el) => el.textContent ?? "").filter((text) => /[\u0600-\u06FF]/.test(text));
}

function renderPage(lang: "en" | "ar") {
  return render(<LanguageProvider initialLang={lang}><ProductsPage /></LanguageProvider>);
}

describe("products list in Arabic (NEX-64)", () => {
  it("leaves no English behind: title, tabs, filters, headers, badges, pager", () => {
    const { container } = renderPage("ar");
    for (const english of ["Products", "Add Product", "Coins", "Ounces", "All categories", "All", "Image", "Code", "Name", "Category", "Karat", "Weight", "Stock", "Live Price", "Status", "Actions", "USED", "RESERVED", "low", "Prev", "Next"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
    expect(screen.getByText(ar.products.status.RESERVED)).toBeInTheDocument();
    expect(screen.getByText(ar.products.usedBadge)).toBeInTheDocument();
    expect(screen.getByText(ar.orders.showing(1, 20, 45))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
    expect(arabicInMono(container)).toEqual([]);
  });

  it("names the filters and the icon-only row controls", () => {
    renderPage("ar");
    expect(screen.getByLabelText(ar.products.searchPlaceholder)).toHaveAttribute("placeholder", ar.products.searchPlaceholder);
    expect(screen.getByLabelText(ar.products.category).tagName).toBe("SELECT");
    expect(screen.getByRole("button", { name: ar.products.deactivate })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ar.products.activate })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: ar.common.edit })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: ar.deleteDialog.confirm })).toHaveLength(2);
  });

  it("opens the delete confirmation in Arabic", () => {
    const { container } = renderPage("ar");
    fireEvent.click(screen.getAllByRole("button", { name: ar.deleteDialog.confirm })[0]);
    expect(screen.getByText(ar.deleteDialog.title)).toBeInTheDocument();
    expect(screen.getByText("Twisted Ring (RNG-0042)")).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });
});

describe("products list in English is unchanged", () => {
  it("keeps the original wording", () => {
    renderPage("en");
    expect(screen.getByRole("heading", { name: "Products" })).toBeInTheDocument();
    expect(screen.getByText("Showing 1–20 of 45")).toBeInTheDocument();
    expect(screen.getByText("USED")).toBeInTheDocument();
    expect(screen.getByText("RESERVED")).toBeInTheDocument();
    expect(screen.getByText("💎 Stones")).toBeInTheDocument();
    expect(screen.getByText("low")).toBeInTheDocument();
    expect(screen.getAllByText("4.25g")).toHaveLength(2);
    for (const header of ["Image", "Code", "Name", "Category", "Karat", "Weight", "Stock", "Live Price", "Status", "Actions"]) {
      expect(screen.getByRole("columnheader", { name: header })).toBeInTheDocument();
    }
  });
});

// NEX-54: the Live Price column is computed from GET /gold-price, whose rates are
// moving from JSON numbers to exact decimal strings.
describe("products list — live price from a string or a number rate (NEX-54)", () => {
  afterEach(() => { gold.rate = { rate_24k: 100 }; settings.value = { markup_k18: 0, markup_k21: 0, markup_k24: 0 }; });

  const livePrices = () => screen.getAllByRole("row").slice(1).map((row) => row.querySelectorAll("td")[7].textContent);

  it("prices every row identically for both shapes", () => {
    // 141.66 × 0.875 × 4.25 g = 526.80 → +10% = 579.48 → + $15 making + $120 stone = 714.48
    gold.rate = { rate_24k: 141.66 };
    const numeric = renderPage("en");
    expect(livePrices()).toEqual(["$714.48", "$594.48"]);
    numeric.unmount();

    gold.rate = { rate_24k: "141.66" };
    renderPage("en");
    expect(livePrices()).toEqual(["$714.48", "$594.48"]);
  });

  it("adds the stone value and the karat markup, like the form preview and the till lookup", () => {
    settings.value = { markup_k18: 0, markup_k21: 2, markup_k24: 0 };
    gold.rate = { rate_24k: 141.66 };
    renderPage("en");
    // (141.66 × 0.875 + $2) × 4.25 g = 535.30 → +10% = 588.83 → + $15 making + $120 stone = 723.83
    const withBoth = calculatePrice({ rate24k: 141.66, karat: "K21", weightGrams: 4.25, marginPercent: 10, makingCharge: 15, karatMarkup: 2, stoneValue: 120 });
    expect(withBoth.finalPrice).toBe(723.83);
    expect(livePrices()).toEqual(["$723.83", "$603.83"]);
  });

  it("shows the missing-amount dash, never a price built on zero, when the rate cannot be read", () => {
    gold.rate = { rate_24k: "n/a" };
    renderPage("en");
    expect(livePrices()).toEqual(["—", "—"]);
  });
});

// Product.stone_value_usd is a Decimal: a string on the wire.
describe("products list — the stones badge reads the stone value as a number", () => {
  afterEach(() => { list.items[0] = product({}); });

  it.each([
    ["120.00", 1], [120, 1], ["0.00", 0], [0, 0], [null, 0], ["n/a", 0],
  ])("stone_value_usd=%j shows %i badge(s)", (stone_value_usd, count) => {
    list.items[0] = product({ stone_value_usd });
    renderPage("en");
    expect(screen.queryAllByText("💎 Stones")).toHaveLength(count);
  });
});

describe("products list — adjust a product's stock (I2)", () => {
  const post = vi.mocked(apiMock.post);
  afterEach(() => { post.mockReset(); mutate.mockClear(); });

  function openAndFill() {
    renderPage("en");
    fireEvent.click(screen.getByRole("button", { name: en.unitCatalog.rowAction(en.unitCatalog.adjustStock, "RNG-0042") }));
    expect(screen.getByText(/On hand/i)).toHaveTextContent("RNG-0042");
    fireEvent.change(screen.getByLabelText(en.unitCatalog.deltaQty), { target: { value: "-1" } });
    fireEvent.change(screen.getByLabelText(en.unitCatalog.notes), { target: { value: "dropped" } });
    fireEvent.click(screen.getByRole("button", { name: en.unitCatalog.apply }));
  }

  it("Adjust stock on a product posts {target_type: 'PRODUCT', target_id, delta: '-1', reason, notes} and refreshes the list", async () => {
    post.mockResolvedValue({});
    openAndFill();
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith("/adjustments", { target_type: "PRODUCT", target_id: "p1", delta: "-1", reason: "CORRECTION", notes: "dropped" });
    expect(screen.queryByText(en.unitCatalog.deltaQty)).toBeNull();
  });

  it.each([
    [409, "Cannot adjust RNG-0042: it was melted."],
    [422, "Adjustment would push on_hand_qty below zero: current 1, delta -5"],
  ])("a %i from the backend shows its text in the dialog (mocked ApiError)", async (status, detail) => {
    post.mockRejectedValue(new ApiError(status, detail));
    openAndFill();
    expect(await screen.findByRole("alert")).toHaveTextContent(detail);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("a MELTED row has a disabled adjust button", () => {
    list.items[0] = product({ status: "MELTED" });
    renderPage("en");
    const btn = screen.getByRole("button", { name: en.unitCatalog.rowAction(en.unitCatalog.adjustStock, "RNG-0042") });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("title", en.products.meltedNoAdjust);
    list.items[0] = product({});
  });
});

describe("products list — a failed status toggle is shown, not swallowed (audit #20)", () => {
  const patch = vi.mocked(apiMock.patch);
  afterEach(() => { patch.mockReset(); mutate.mockClear(); });

  it("shows the server's reason and does not refresh", async () => {
    patch.mockRejectedValue(new ApiError(409, "Product is melted"));
    renderPage("en");
    fireEvent.click(screen.getAllByRole("button", { name: en.products.deactivate })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Product is melted");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("a double click sends one toggle", async () => {
    let resolve!: (v: unknown) => void;
    patch.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderPage("en");
    const btn = screen.getAllByRole("button", { name: en.products.deactivate })[0];
    fireEvent.click(btn); fireEvent.click(btn);
    expect(patch).toHaveBeenCalledTimes(1);
    resolve({});
    await waitFor(() => expect(mutate).toHaveBeenCalled());
  });
});

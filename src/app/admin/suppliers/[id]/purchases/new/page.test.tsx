import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import NewPurchasePage from "@/app/admin/suppliers/[id]/purchases/new/page";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";
import { api } from "@/lib/api-client";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "s1" }), useRouter: () => ({ push: vi.fn() }) }));
const swr = vi.hoisted(() => ({ byKey: {} as Record<string, unknown> }));
vi.mock("swr", () => ({ default: (key: string) => ({ data: swr.byKey[key], error: undefined, isLoading: false, isValidating: false, mutate: vi.fn() }) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn(), api: { post: vi.fn() } }));

const LOT_ID = "7b1e4c90-55aa-4d2f-9c11-0a1b2c3d4e5f";
const supplier = { supplier: { id: "s1", name: "Abu Ali Gold" } };
const lots = { items: [{ id: LOT_ID, karat: "K21", weight_grams: 50, weight_remaining_grams: 30.25, source: "SUPPLIER", acquired_at: "2026-03-12T10:00:00Z", label: null, is_depleted: false }] };
const coins = { items: [{ id: "c1", code: "LIRA-21", karat: "K21", weight_grams: 8 }] };
const ounces = { items: [{ id: "o1", code: "OZ-PAMP", karat: "K24", weight_grams: 31.1 }] };

/** Every string a user can see or hear: text nodes plus placeholder / title / aria-label. */
function uiStrings(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) out.push(walker.currentNode.textContent ?? "");
  root.querySelectorAll("[placeholder],[title],[aria-label]").forEach((el) => {
    for (const attr of ["placeholder", "title", "aria-label"]) out.push(el.getAttribute(attr) ?? "");
  });
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The strings that still carry Latin words once the known data values are taken out. */
function englishLeft(root: HTMLElement, data: (string | RegExp)[]): string[] {
  return uiStrings(root).filter((s) => /[A-Za-z]{2,}/.test(data.reduce<string>((rest, d) => rest.split(d).join(""), s)));
}

/** Elements whose classes pin a side (text-left, ml-2, pr-4 …) instead of following the reading direction. */
function physicalClasses(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll("[class]"))
    .map((el) => el.getAttribute("class") ?? "")
    .filter((classes) => /(^|\s)(text-(left|right)|-?m[lr]-\S+|p[lr]-\S+)(\s|$)/.test(classes));
}

/** Every leaf of a dictionary namespace, with function-valued keys called on sample arguments. */
function leaves(node: unknown, path: string): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  if (typeof node === "function") return [[path, String((node as (...args: unknown[]) => unknown)(2, 3, 4))]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => leaves(value, `${path}.${key}`));
}

// Left as-is on purpose: the supplier's name comes from the database, and
// coin / ounce codes are machine identifiers.
const DATA = [supplier.supplier.name, coins.items[0].code, ounces.items[0].code];

function renderPage(lang: "en" | "ar") {
  return render(<LanguageProvider initialLang={lang}><NewPurchasePage /></LanguageProvider>);
}

/** A field with a visible label: found by that text, and the label's control is the field. */
function expectLabelled(text: string, tagName: string) {
  const control = screen.getByLabelText(text);
  expect(control.tagName, text).toBe(tagName);
  const label = control.closest("label") as HTMLLabelElement;
  expect(label, text).not.toBeNull();
  expect(label.control, text).toBe(control);
  return control;
}

/** The hint under "Cash paid now": the amount is its only <bdi>. */
const differenceHint = () => screen.getByText(/^\$[\d,.]+$/, { selector: "bdi" }).parentElement as HTMLElement;

/** Walks the whole form: mixed mode, one gold payment line, one item of each kind. */
function fillEveryBranch(dict: typeof en) {
  const sp = dict.supplierPurchase;
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${sp.mode.MIXED}`) }));
  fireEvent.click(screen.getByRole("button", { name: sp.addGoldLine }));
  for (const kind of ["PURE_GOLD", "COIN", "OUNCE", "PRODUCT"] as const) {
    fireEvent.click(screen.getByRole("button", { name: sp.addItem }));
    const item = screen.getAllByRole("group").at(-1) as HTMLElement;
    fireEvent.change(within(item).getByLabelText(sp.itemKind), { target: { value: kind } });
  }
}

describe("new supplier purchase labels and i18n (NEX-64)", () => {
  beforeEach(() => {
    swr.byKey = {
      "/suppliers/s1": supplier,
      "/lots?page_size=200": lots,
      "/coins?is_active=true&page_size=200": coins,
      "/ounces?is_active=true&page_size=200": ounces,
    };
  });

  it("the deal fields are reachable by label and the label's control is the input", () => {
    renderPage("en");
    const sp = en.supplierPurchase;
    expect(expectLabelled(sp.totalCashDue, "INPUT")).toHaveAttribute("type", "number");
    expectLabelled(sp.cashPaidNow, "INPUT");
    expectLabelled(sp.notes, "TEXTAREA");
    // The hint under "Cash paid now" is not swallowed into the field's name.
    expect(screen.getByLabelText(sp.cashPaidNow).closest("label")).toHaveTextContent(new RegExp(`^${sp.cashPaidNow}$`));
    expect(differenceHint()).toHaveTextContent("Difference ($0.00) becomes cash debt.");
    fireEvent.change(screen.getByLabelText(sp.totalCashDue), { target: { value: "1500" } });
    fireEvent.change(screen.getByLabelText(sp.cashPaidNow), { target: { value: "249.5" } });
    expect(differenceHint()).toHaveTextContent("Difference ($1,250.50) becomes cash debt.");

    fireEvent.click(screen.getByRole("button", { name: /^MIXED/ }));
    expectLabelled(sp.tradeMarkup, "INPUT");
    // One label over four inputs is a group: the legend names it, each karat names its input.
    const goldDue = screen.getByRole("group", { name: sp.totalGoldDue });
    for (const karat of ["K18", "K21", "K22", "K24"]) {
      const input = within(goldDue).getByLabelText(karat);
      expect((input.closest("label") as HTMLLabelElement).control, karat).toBe(input);
    }
  });

  it("the payment mode buttons say which one is selected", () => {
    renderPage("en");
    expect(screen.getByRole("button", { name: /^CASH/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /^GOLD/ }));
    expect(screen.getByRole("button", { name: /^GOLD/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^CASH/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("each gold payment line is a numbered group that names its three controls and its remove button", () => {
    renderPage("en");
    const sp = en.supplierPurchase;
    fireEvent.click(screen.getByRole("button", { name: /^GOLD/ }));
    fireEvent.click(screen.getByRole("button", { name: sp.addGoldLine }));
    fireEvent.click(screen.getByRole("button", { name: sp.addGoldLine }));

    // Two lines repeat the same three controls: the numbered group tells them apart.
    const section = screen.getByRole("group", { name: sp.goldPaidNow });
    const first = within(section).getByRole("group", { name: sp.goldLineN(1) });
    const second = within(section).getByRole("group", { name: sp.goldLineN(2) });
    for (const line of [first, second]) {
      expect(within(line).getByLabelText(sp.karat).tagName).toBe("SELECT");
      expect(within(line).getByLabelText(sp.grams)).toHaveAttribute("type", "number");
      expect(within(line).getByRole("button", { name: sp.removeGoldLine })).toBeInTheDocument();
    }
    const lot = within(first).getByLabelText(sp.lot);
    // an unnamed lot reads as where it came from and when, never its id
    expect(within(lot).getByRole("option", { name: `${en.lots.sources.SUPPLIER} · 12 Mar 2026 · 30.250g` })).toBeInTheDocument();
    expect(within(second).getByLabelText(sp.lot)).not.toBe(lot);

    fireEvent.click(within(first).getByRole("button", { name: sp.removeGoldLine }));
    expect(within(section).getByRole("group", { name: sp.goldLineN(1) })).toBeInTheDocument();
    expect(within(section).queryByRole("group", { name: sp.goldLineN(2) })).toBeNull();
  });

  it("follows the reading direction: logical utilities only, and the back arrow flips", () => {
    const { container } = renderPage("ar");
    fillEveryBranch(ar);
    fireEvent.change(within(screen.getByRole("group", { name: ar.supplierPurchase.totalGoldDue })).getByLabelText("K21"), { target: { value: "5" } });
    expect(screen.getByText(ar.supplierPurchase.pickedVsDue, { exact: false })).toBeInTheDocument();
    expect(physicalClasses(container)).toEqual([]);
    expect(container.querySelector("svg.lucide-arrow-left")).toHaveClass("rtl:rotate-180");
    container.querySelectorAll("svg[class*='lucide-arrow-'], svg[class*='lucide-chevron-left'], svg[class*='lucide-chevron-right'], svg[class*='lucide-toggle-']").forEach((icon) => expect(icon).toHaveClass("rtl:rotate-180"));
    expect(screen.getByRole("button", { name: new RegExp(`^${ar.supplierPurchase.mode.CASH}`) })).toHaveClass("text-start");
    // The Arabic-name field is right-to-left in both languages; "start" is its right edge.
    const nameAr = screen.getByLabelText(ar.common.nameAr);
    expect(nameAr).toHaveAttribute("dir", "rtl");
    expect(nameAr).toHaveClass("text-start");
  });

  it("every item control has a name, whatever the item kind", () => {
    renderPage("en");
    const sp = en.supplierPurchase;
    fireEvent.click(screen.getByRole("button", { name: sp.addItem }));
    const item = screen.getByRole("group", { name: sp.itemN(1) });
    const kind = within(item).getByLabelText(sp.itemKind);
    const names = () => Array.from(item.querySelectorAll("input, select, textarea")).map((el) => el.getAttribute("aria-label"));

    expect(names()).toEqual([sp.itemKind, sp.unitCost, sp.karat, sp.weight, en.lots.lotName, sp.itemNotes]);
    fireEvent.change(kind, { target: { value: "COIN" } });
    expect(names()).toEqual([sp.itemKind, sp.unitCost, sp.coinType, sp.qty]);
    expect(within(item).getByRole("option", { name: "LIRA-21 · K21 · 8g" })).toBeInTheDocument();
    fireEvent.change(kind, { target: { value: "OUNCE" } });
    expect(names()).toEqual([sp.itemKind, sp.unitCost, sp.ounceType, sp.qty]);
    fireEvent.change(kind, { target: { value: "PRODUCT" } });
    expect(names()).toEqual([sp.itemKind, sp.unitCost, sp.stoneCost, en.common.nameEn, en.common.nameAr, sp.category, sp.karat, sp.weight, sp.margin, sp.makingCharge]);

    fireEvent.click(within(item).getByRole("button", { name: sp.removeItem }));
    expect(screen.getByText(sp.noItems)).toBeInTheDocument();
  });

  it("renders every branch of the form in Arabic with no English left behind", () => {
    const { container } = renderPage("ar");
    const sp = ar.supplierPurchase;
    fillEveryBranch(ar);

    expect(screen.getByRole("link", { name: sp.backTo("Abu Ali Gold") })).toHaveAttribute("href", "/admin/suppliers/s1");
    expect(screen.getByRole("heading", { name: sp.title })).toBeInTheDocument();
    for (const text of [sp.totalCashDue, sp.cashPaidNow, sp.tradeMarkup, sp.notes]) {
      expect(screen.getByLabelText(text), text).toBeInTheDocument();
    }
    expect(screen.getByRole("group", { name: sp.totalGoldDue })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: sp.goldPaidNow })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: sp.goldLineN(1) })).toBeInTheDocument();
    // The amount sits where the Arabic sentence wants it, isolated left-to-right.
    expect(differenceHint()).toHaveTextContent(sp.cashDifference.replace("{amount}", "$0.00"));
    expect(screen.getByText("$0.00").closest("bdi")).toHaveAttribute("dir", "ltr");
    expect(screen.getAllByRole("option", { name: sp.kind.PURE_GOLD })).toHaveLength(4);
    expect(screen.getByRole("option", { name: "LIRA-21 · K21 · 8g" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: sp.recordPurchase })).toBeEnabled();
    expect(screen.getByRole("link", { name: ar.common.cancel })).toBeInTheDocument();

    for (const english of ["New supplier purchase", "Payment mode", "Deal split", "CASH", "GOLD", "MIXED", "Items received", "Add item", "Notes", "Cancel", "Record Purchase"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
    for (const placeholder of ["grams", "Unit cost USD", "weight g", "notes", "qty", "Name (English)", "Category", "margin %", "making charge"]) {
      expect(screen.queryByPlaceholderText(placeholder), placeholder).toBeNull();
    }
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it("the no-English check is not vacuous: it flags the English render", () => {
    const { container } = renderPage("en");
    fillEveryBranch(en);
    expect(englishLeft(container, DATA)).toEqual(expect.arrayContaining(["New supplier purchase", "Unit cost USD", "— pick coin type —", "Remove item"]));
  });

  it("falls back to a generic back link until the supplier has loaded", () => {
    swr.byKey = {};
    renderPage("ar");
    expect(screen.getByRole("link", { name: ar.supplierPurchase.backToSupplier })).toBeInTheDocument();
  });
});

describe("the supplierPurchase namespace is translated, not English placeholders", () => {
  it("both languages keep the {amount} token the page splits on", () => {
    expect(en.supplierPurchase.cashDifference.split("{amount}")).toHaveLength(2);
    expect(ar.supplierPurchase.cashDifference.split("{amount}")).toHaveLength(2);
  });

  it("every ar.supplierPurchase key differs from English and is written in Arabic", () => {
    const english = new Map(leaves(en.supplierPurchase, "supplierPurchase"));
    const untranslated = leaves(ar.supplierPurchase, "supplierPurchase")
      .filter(([path, value]) => value === english.get(path) || !/[؀-ۿ]/.test(value))
      .map(([path]) => path);
    // The Arabic-name field shows an Arabic placeholder in both languages, on purpose.
    expect(untranslated).toEqual(["supplierPurchase.nameArPlaceholder"]);
  });
});

describe("stone cost on a purchased piece (open point 2 a)", () => {
  beforeEach(() => {
    swr.byKey = { "/suppliers/s1": supplier, "/lots?page_size=200": lots };
    vi.mocked(api.post).mockReset();
    vi.mocked(api.post).mockResolvedValue({});
  });
  const sp = en.supplierPurchase;

  /** One PRODUCT item at 1000, optionally with a stone; returns the product spec that was posted. */
  async function submitProduct(stone: string, mode?: RegExp) {
    renderPage("en");
    if (mode) fireEvent.click(screen.getByRole("button", { name: mode }));
    fireEvent.click(screen.getByRole("button", { name: sp.addItem }));
    const item = screen.getByRole("group", { name: sp.itemN(1) });
    fireEvent.change(within(item).getByLabelText(sp.itemKind), { target: { value: "PRODUCT" } });
    fireEvent.change(within(item).getByLabelText(sp.unitCost), { target: { value: "1000.00" } });
    if (stone) fireEvent.change(within(item).getByLabelText(sp.stoneCost), { target: { value: stone } });
    return item;
  }
  async function posted() {
    fireEvent.click(screen.getByRole("button", { name: sp.recordPurchase }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, body] = vi.mocked(api.post).mock.calls[0] as [string, { items: { product: Record<string, unknown> }[] }];
    expect(url).toBe("/suppliers/s1/purchases");
    return body.items[0].product;
  }

  it("a filled stone cost is sent as product.stone_cost_usd '200.00'", async () => {
    const item = await submitProduct("200.00");
    const box = within(item).getByLabelText(sp.stoneCost);
    expect(box).toHaveAttribute("min", "0");
    expect(box).toHaveAttribute("step", "0.01");
    expect(box).toHaveAccessibleDescription(sp.stoneCostHint);
    expect((await posted()).stone_cost_usd).toBe("200.00");
  });

  it("an empty stone cost sends no stone_cost_usd key", async () => {
    await submitProduct("");
    expect(Object.keys(await posted())).not.toContain("stone_cost_usd");
  });

  it("in GOLD mode there is no stone box and no stone_cost_usd key", async () => {
    const item = await submitProduct("200.00");
    fireEvent.click(screen.getByRole("button", { name: /^GOLD/ }));
    expect(within(item).queryByLabelText(sp.stoneCost)).toBeNull();
    expect(Object.keys(await posted())).not.toContain("stone_cost_usd");
    // Back to CASH: the box returns empty, the cleared value does not come back.
    fireEvent.click(screen.getByRole("button", { name: /^CASH/ }));
    expect(within(item).getByLabelText(sp.stoneCost)).toHaveValue(null);
  });

  it("paid in cash, the due is the items' total: read-only, and that is what is sent", async () => {
    await submitProduct("");
    const due = screen.getByLabelText(sp.totalCashDue);
    expect(due).toHaveValue(1000);
    expect(due).toHaveAttribute("readonly");
    expect(due).toHaveAccessibleDescription(sp.cashDueFromItems);
    fireEvent.click(screen.getByRole("button", { name: sp.recordPurchase }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect((vi.mocked(api.post).mock.calls[0] as [string, { total_cash_due: string }])[1].total_cash_due).toBe("1000.00");
  });

  it("the category is picked from the saved categories, and its id is sent", async () => {
    swr.byKey["/categories"] = [
      { id: "c1", name_en: "Rings", name_ar: "خواتم", slug: "rings", is_active: true, created_at: "" },
      { id: "c2", name_en: "Bracelets", name_ar: "أساور", slug: "bracelets", is_active: true, created_at: "" },
    ];
    const item = await submitProduct("");
    const pick = within(item).getByRole("combobox", { name: sp.category });
    expect(within(pick).getAllByRole("option").map((o) => o.textContent)).toEqual([en.products.selectCategory, "Rings", "Bracelets"]);
    fireEvent.change(pick, { target: { value: "c2" } });
    const product = await posted();
    expect(product.category_id).toBe("c2");
    expect(product.category).toBe("Bracelets");
  });
});

describe("an incomplete gold payment line is caught before the request", () => {
  beforeEach(() => {
    swr.byKey = { "/suppliers/s1": supplier, "/lots?page_size=200": lots };
    vi.mocked(api.post).mockReset();
    vi.mocked(api.post).mockResolvedValue({});
  });
  const sp = en.supplierPurchase;

  it("empty grams: nothing is posted, the alert says why and the grams box turns invalid; filled, it posts", async () => {
    renderPage("en");
    fireEvent.click(screen.getByRole("button", { name: /^GOLD/ }));
    fireEvent.click(screen.getByRole("button", { name: sp.addItem })); // the save button needs one item
    fireEvent.click(screen.getByRole("button", { name: sp.addGoldLine }));
    const line = screen.getByRole("group", { name: sp.goldLineN(1) });
    const lot = within(line).getByLabelText(sp.lot);
    const grams = within(line).getByLabelText(sp.grams);
    expect(grams).toHaveAttribute("aria-invalid", "false"); // no red before the first submit
    fireEvent.change(within(line).getByLabelText(sp.karat), { target: { value: lots.items[0].karat } });
    fireEvent.change(lot, { target: { value: LOT_ID } });
    fireEvent.change(grams, { target: { value: "" } }); // picking the lot filled it in

    fireEvent.click(screen.getByRole("button", { name: sp.recordPurchase }));
    expect(await screen.findByRole("alert")).toHaveTextContent(sp.goldLineIncomplete);
    expect(api.post).not.toHaveBeenCalled();
    expect(grams).toHaveAttribute("aria-invalid", "true");
    expect(lot).toHaveAttribute("aria-invalid", "false");

    fireEvent.change(grams, { target: { value: "5" } });
    expect(grams).toHaveAttribute("aria-invalid", "false");
    fireEvent.click(screen.getByRole("button", { name: sp.recordPurchase }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [, body] = vi.mocked(api.post).mock.calls[0] as [string, { gold_payments_at_creation: unknown[] }];
    expect(body.gold_payments_at_creation).toEqual([{ lot_id: LOT_ID, grams: "5", karat: lots.items[0].karat }]);
  });
});

describe("picking a lot fills in its grams", () => {
  const LOT_2 = "2c9d0e11-0000-4000-8000-000000000002";
  beforeEach(() => {
    const second = { ...lots.items[0], id: LOT_2, weight_grams: 40, weight_remaining_grams: 40 };
    swr.byKey = { "/suppliers/s1": supplier, "/lots?page_size=200": { items: [...lots.items, second] } };
  });
  const sp = en.supplierPurchase;

  /** GOLD mode, K21 due typed (or not), then one line per lot pick; returns each line's grams box. */
  function pick(due: string | null, lines: number, lotIds = [LOT_ID, LOT_2]) {
    renderPage("en");
    fireEvent.click(screen.getByRole("button", { name: /^GOLD/ }));
    if (due !== null) fireEvent.change(within(screen.getByRole("group", { name: sp.totalGoldDue })).getByLabelText("K21"), { target: { value: due } });
    return Array.from({ length: lines }, (_, i) => {
      fireEvent.click(screen.getByRole("button", { name: sp.addGoldLine }));
      const line = screen.getByRole("group", { name: sp.goldLineN(i + 1) });
      fireEvent.change(within(line).getByLabelText(sp.lot), { target: { value: lotIds[i] } });
      return within(line).getByLabelText(sp.grams);
    });
  }

  it("the rest of the due when the lot holds more: 10 of its 30.25", () => {
    expect(pick("10", 1)[0]).toHaveValue(10);
  });
  it("the whole lot when the due is larger: 30.25 of 50", () => {
    expect(pick("50", 1)[0]).toHaveValue(30.25);
  });
  it("a second lot takes only what the first left: 50 due → 30.25, then 19.75 of the 40", () => {
    const [first, second] = pick("50", 2);
    expect([first, second].map((g) => (g as HTMLInputElement).value)).toEqual(["30.25", "19.75"]);
  });
  it("nothing due typed yet: the whole lot", () => {
    expect(pick(null, 1)[0]).toHaveValue(30.25);
  });
  it("the due already covered: left empty, so the submit check catches it", () => {
    expect(pick("30.25", 2)[1]).toHaveValue(null);
  });
  it("the same lot on a second line offers only what the first left in it: 30.25 taken → empty", () => {
    expect(pick("50", 2, [LOT_ID, LOT_ID])[1]).toHaveValue(null);
  });
});

describe("lots carry the owner's name", () => {
  beforeEach(() => {
    swr.byKey = { "/suppliers/s1": supplier, "/lots?page_size=200": { items: [{ ...lots.items[0], label: "Safe box 1" }] } };
    vi.mocked(api.post).mockReset();
    vi.mocked(api.post).mockResolvedValue({});
  });
  const sp = en.supplierPurchase;

  it("a named lot reads as its name in the picker", () => {
    renderPage("en");
    fireEvent.click(screen.getByRole("button", { name: /^GOLD/ }));
    fireEvent.click(screen.getByRole("button", { name: sp.addGoldLine }));
    const lot = within(screen.getByRole("group", { name: sp.goldLineN(1) })).getByLabelText(sp.lot);
    expect(within(lot).getByRole("option", { name: "Safe box 1 · 30.250g" })).toBeInTheDocument();
  });

  it("a pure-gold line sends the name typed for its new lot, and no key when left blank", async () => {
    renderPage("en");
    for (const name of ["Bar from Sami", "  "]) {
      fireEvent.click(screen.getByRole("button", { name: sp.addItem }));
      const item = screen.getAllByRole("group").at(-1) as HTMLElement;
      fireEvent.change(within(item).getByLabelText(sp.weight), { target: { value: "12.5" } });
      fireEvent.change(within(item).getByLabelText(en.lots.lotName), { target: { value: name } });
    }
    fireEvent.click(screen.getByRole("button", { name: sp.recordPurchase }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [, body] = vi.mocked(api.post).mock.calls[0] as [string, { items: Record<string, unknown>[] }];
    expect(body.items.map((i) => i.lot_label)).toEqual(["Bar from Sami", undefined]);
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import StockTakeDetailPage from "@/app/admin/stock-take/[id]/page";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

const swr = vi.hoisted(() => ({ byKey: {} as Record<string, unknown> }));
vi.mock("swr", () => ({ default: (key: string) => ({ data: swr.byKey[key], error: undefined, isLoading: false, isValidating: false, mutate: vi.fn() }) }));
const api = vi.hoisted(() => ({ post: vi.fn<(path: string, body?: unknown) => Promise<unknown>>(() => Promise.resolve({})), patch: vi.fn(() => Promise.resolve({})), delete: vi.fn(() => Promise.resolve({})) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn(), api }));

const TAKE_ID = "3f2a9c1b-0000-4000-8000-000000000001";
const COIN_ID = "c01dbeef-0000-4000-8000-000000000002";
const INACTIVE_COIN_ID = "dead0000-0000-4000-8000-000000000004";
const OUNCE_ID = "0a11ce00-0000-4000-8000-000000000003";
const STARTED = "2026-09-05T10:00:00Z";
const CLOSED = "2026-09-06T08:30:00Z";

const unit = (over: Record<string, unknown>) => ({
  id: COIN_ID, code: "LIRA-8G", name_en: "Gold Lira", name_ar: "ليرة ذهب", karat: "K21", weight_grams: 8, markup_per_gram: 0,
  margin_mode: "USD", margin_value: 0, on_hand_qty: 10, min_stock_qty: null, photo_url: null, is_active: true,
  created_at: STARTED, updated_at: STARTED, ...over,
});
const line = (over: Record<string, unknown>) => ({
  id: "l1", stock_take_id: TAKE_ID, ref_type: "COIN_STOCK", ref_id: COIN_ID, counted_qty: 8, expected_qty_at_submit: 10,
  variance: -2, resolution: "PENDING", rejection_reason: null, adjustment_id: null, resolved_at: null,
  resolved_by_user_id: null, created_at: STARTED, ...over,
});
const take = (over: Record<string, unknown>) => ({
  id: TAKE_ID, started_at: STARTED, started_by_user_id: "u1", submitted_at: null, closed_at: null, status: "DRAFT",
  notes: null, lines: [], ...over,
});

// What the database supplies (names, codes, ids, staff-typed text): not
// interface copy, so not expected to be Arabic.
const DATA = [
  "Gold Lira", "1oz Bar", "LIRA-8G", "OZ-1", "counted twice, still short",
  TAKE_ID.slice(0, 8), COIN_ID.slice(0, 8), OUNCE_ID.slice(0, 8), "Retired Lira",
];

/** Text a user reads or a screen reader announces, minus the given data values. */
function englishLeft(root: HTMLElement, data: string[] = DATA): string[] {
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) found.push(walker.currentNode.textContent ?? "");
  root.querySelectorAll("[placeholder],[title],[aria-label],[alt]").forEach((el) => {
    for (const attr of ["placeholder", "title", "aria-label", "alt"]) found.push(el.getAttribute(attr) ?? "");
  });
  return found
    .map((text) => data.reduce((rest, value) => rest.split(value).join(""), text).trim())
    .filter((text) => /[A-Za-z]{2,}/.test(text));
}

/** globals.css lays .font-mono out left-to-right in RTL: fine for codes, wrong for Arabic words. */
function arabicInMono(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll(".font-mono")).map((el) => el.textContent ?? "").filter((text) => /[\u0600-\u06FF]/.test(text));
}

/** Every <label> on screen must reach a control: a click focuses it and it names the field. */
function labelsWithoutControl(): string[] {
  return Array.from(document.querySelectorAll("label")).filter((label) => label.control === null).map((label) => label.textContent ?? "");
}

function renderPage(lang: "en" | "ar", data: unknown, extra: Record<string, unknown> = {}) {
  swr.byKey = {
    ...extra,
    [`/stock-takes/${TAKE_ID}`]: data,
    // names for review lines come from the unfiltered list, so a coin since made inactive is still named
    "/coins?page_size=200": { items: [unit({}), unit({ id: INACTIVE_COIN_ID, code: "OLD-1", name_en: "Retired Lira", is_active: false })], total: 2 },
    "/ounces?page_size=200": { items: [unit({ id: OUNCE_ID, code: "OZ-1", name_en: "1oz Bar", on_hand_qty: 3 })], total: 1 },
    "/coins?page_size=200&is_active=true": { items: [unit({})], total: 1 },
    "/ounces?page_size=200&is_active=true": { items: [unit({ id: OUNCE_ID, code: "OZ-1", name_en: "1oz Bar", on_hand_qty: 3 })], total: 1 },
  };
  return render(<LanguageProvider initialLang={lang}><StockTakeDetailPage params={{ id: TAKE_ID }} /></LanguageProvider>);
}

const submitted = take({
  status: "SUBMITTED",
  submitted_at: STARTED,
  lines: [
    line({ id: "l1" }),
    line({ id: "l2", ref_type: "OUNCE_STOCK", ref_id: OUNCE_ID, counted_qty: 4, expected_qty_at_submit: 3, variance: 1 }),
    line({ id: "l3", counted_qty: 10, variance: 0, resolution: "NO_VARIANCE" }),
  ],
});

describe("stock-take detail: counting screen in Arabic (NEX-64)", () => {
  beforeEach(() => api.post.mockClear());

  it("leaves no English behind", () => {
    const { container } = renderPage("ar", take({ lines: [line({ expected_qty_at_submit: null, variance: null })] }));
    for (const english of ["Back to history", "Two distinct steps", "Save count", "Submit for review", "Approve each variance", "Coins", "Ounce bars", "Code", "Name", "System says", "Counted", "Status", "Not yet counted", "Remove", "Submit count for review", "Draft"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
    expect(screen.getByText(ar.stockTake.stepsTitle)).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.savedCount(8))).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.linesCounted(1))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it("names every count field, so a screen reader does not announce a bare number box", () => {
    renderPage("ar", take({}));
    const lira = screen.getByLabelText(ar.stockTake.countFor("Gold Lira"));
    const bar = screen.getByLabelText(ar.stockTake.countFor("1oz Bar"));
    expect(lira).toHaveAttribute("type", "number");
    expect(bar).not.toBe(lira);
  });

  it("System says counts the pieces unpaid orders hold, as the take itself will", () => {
    renderPage("en", take({}), { "/products?search=RNG-1&page_size=20": { items: [unit({ id: "p1", name_en: "Gold Ring", on_hand_qty: 0, held_qty: 1 })], total: 1 } });
    swr.byKey["/coins?page_size=200&is_active=true"] = { items: [unit({ on_hand_qty: 2, held_qty: 1 })], total: 1 };
    fireEvent.change(screen.getByLabelText(en.stockTake.productSearchLabel), { target: { value: "RNG-1" } });
    fireEvent.click(screen.getByRole("button", { name: en.common.search }));
    const systemSays = (name: string) => within(screen.getByLabelText(en.stockTake.countFor(name)).closest("tr")!).getAllByRole("cell")[2].textContent;
    expect(systemSays("Gold Ring")).toBe("1");
    expect(systemSays("Gold Lira")).toBe("3");
    expect(systemSays("1oz Bar")).toBe("3"); // nothing held
  });

  it("validates in the interface language", () => {
    renderPage("ar", take({}));
    fireEvent.change(screen.getByLabelText(ar.stockTake.countFor("Gold Lira")), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: ar.stockTake.saveCount }));
    expect(screen.getByText(ar.stockTake.countInvalid)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe("stock-take detail: review screen in Arabic (NEX-64)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("leaves no English behind, and words each variance in Arabic", () => {
    const { container } = renderPage("ar", submitted);
    for (const english of ["Awaiting review", "Variances awaiting decision", "Item", "System said", "Variance (plain)", "Action", "Approve", "Reject", "Pending", "No variance", "Already resolved", "Coin", "Ounce", "short by 2", "over by 1", "matches"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
    expect(screen.getByText(ar.stockTake.varianceShort(2))).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.varianceOver(1))).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.varianceMatch)).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.pendingTitle(2))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
    expect(arabicInMono(container)).toEqual([]);
  });

  it("asks for approval in Arabic, and still approves only on confirm", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage("ar", submitted);
    fireEvent.click(screen.getAllByRole("button", { name: ar.stockTake.approve })[0]);
    const message = confirm.mock.calls[0][0] as string;
    expect(message).toContain(ar.stockTake.effectDecrease(10, 8, 2));
    expect(message).toContain(`${ar.stockTake.kindCoin} Gold Lira`);
    expect(message.replace("Gold Lira", "")).not.toMatch(/[A-Za-z]{2,}/);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("the reject dialog's reason field is reachable by its label, and the label's control is the field", () => {
    const { container } = renderPage("ar", submitted);
    fireEvent.click(screen.getAllByRole("button", { name: ar.stockTake.reject })[0]);
    const field = screen.getByLabelText(ar.stockTake.reasonLabel);
    expect(field.tagName).toBe("TEXTAREA");
    const label = screen.getByText(ar.stockTake.reasonLabel).closest("label") as HTMLLabelElement;
    expect(label.control).toBe(field);
    expect(field).toHaveAttribute("placeholder", ar.stockTake.reasonPlaceholder);
    expect(screen.getByText(ar.stockTake.rejectEffect(10, 8))).toBeInTheDocument();
    expect(document.querySelectorAll("label")).toHaveLength(1);
    expect(labelsWithoutControl()).toEqual([]);
    expect(englishLeft(container)).toEqual([]);
  });

  it("keeps the dialog's behaviour: confirm stays disabled until a reason is typed, the backdrop closes it", () => {
    renderPage("ar", submitted);
    fireEvent.click(screen.getAllByRole("button", { name: ar.stockTake.reject })[0]);
    const field = screen.getByLabelText(ar.stockTake.reasonLabel);
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: ar.stockTake.rejectVariance });
    expect(confirm).toBeDisabled();
    fireEvent.change(field, { target: { value: "counted twice, still short" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(dialog); // inside the panel: stays open
    fireEvent.click(field);
    expect(screen.getByLabelText(ar.stockTake.reasonLabel)).toBeInTheDocument();
    fireEvent.click(dialog.parentElement as HTMLElement); // backdrop: closes
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the reject dialog is a real modal dialog: named, focus moves in, Escape closes, focus goes back", () => {
    renderPage("ar", submitted);
    const opener = screen.getAllByRole("button", { name: ar.stockTake.reject })[0];
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: ar.stockTake.rejectVariance });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText(ar.stockTake.reasonLabel)).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("the reject dialog keeps Tab inside it: the page behind is not reachable while it is open", () => {
    renderPage("ar", submitted);
    fireEvent.click(screen.getAllByRole("button", { name: ar.stockTake.reject })[0]);
    const dialog = screen.getByRole("dialog");
    const reason = screen.getByLabelText(ar.stockTake.reasonLabel);
    const cancel = within(dialog).getByRole("button", { name: ar.common.cancel });
    const confirm = within(dialog).getByRole("button", { name: ar.stockTake.rejectVariance });
    const press = (shiftKey = false) => !fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey });

    // No reason yet, so Reject is disabled and Cancel is the last stop.
    cancel.focus();
    expect(press()).toBe(true);
    expect(reason).toHaveFocus();
    expect(press(true)).toBe(true);
    expect(cancel).toHaveFocus();

    // With a reason typed, Reject is the last stop.
    fireEvent.change(reason, { target: { value: "counted twice, still short" } });
    confirm.focus();
    expect(press()).toBe(true);
    expect(reason).toHaveFocus();
    expect(press(true)).toBe(true);
    expect(confirm).toHaveFocus();
    cancel.focus(); // in the middle: the browser's own order
    expect(press()).toBe(false);
  });

  it("the reject dialog cannot be dismissed while the rejection is being submitted", async () => {
    let finish: (value: unknown) => void = () => {};
    api.post.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    renderPage("ar", submitted);
    fireEvent.click(screen.getAllByRole("button", { name: ar.stockTake.reject })[0]);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(screen.getByLabelText(ar.stockTake.reasonLabel), { target: { value: "counted twice, still short" } });
    fireEvent.click(within(dialog).getByRole("button", { name: ar.stockTake.rejectVariance }));
    expect(within(dialog).getByRole("button", { name: ar.stockTake.rejecting })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(dialog.parentElement as HTMLElement);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith(`/stock-takes/${TAKE_ID}/lines/l1/reject`, { reason: "counted twice, still short" });
    await act(async () => finish({}));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("stock-take detail: closed screen in Arabic (NEX-64)", () => {
  const closed = take({
    status: "CLOSED",
    closed_at: CLOSED,
    lines: [
      line({ id: "l1", resolution: "REJECTED", rejection_reason: "counted twice, still short" }),
      line({ id: "l2", ref_type: "OUNCE_STOCK", ref_id: OUNCE_ID, counted_qty: 4, expected_qty_at_submit: 3, variance: 1, resolution: "APPROVED" }),
      line({ id: "l3", counted_qty: 10, variance: 0, resolution: "NO_VARIANCE" }),
    ],
  });

  it("leaves no English behind, and keeps the staff-typed reason as typed", () => {
    const { container } = renderPage("ar", closed);
    for (const english of ["Closed with rejection", "Closed", "Reason for rejecting", "Variance", "Approved", "Rejected"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
    expect(screen.getByText(ar.stockTake.statusClosedRejected)).toBeInTheDocument();
    // 10:00Z and 08:30Z on the Beirut wall clock, Arabic month, Western digits.
    expect(screen.getByText(/^بدأ 05 (أيلول|سبتمبر) 2026\D{1,3}0?1:00\D{0,2}م · أُغلق 06 (أيلول|سبتمبر) 2026\D{1,3}11:30\D{0,2}ص$/)).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.rejectedTitle(1))).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.approvedTitle(1))).toBeInTheDocument();
    expect(screen.getByText(ar.stockTake.matchedTitle(1))).toBeInTheDocument();
    expect(screen.getByText(/counted twice, still short/)).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });
});

describe("stock-take detail in English is unchanged", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the original wording for states, variances and the approval prompt", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage("en", submitted);
    expect(screen.getByText("Awaiting review")).toBeInTheDocument();
    expect(screen.getByText(/^Started 05 Sept? 2026, 13:00$/)).toBeInTheDocument();
    expect(screen.getByText("2 pending variances")).toBeInTheDocument();
    expect(screen.getByText("short by 2")).toBeInTheDocument();
    expect(screen.getByText("over by 1")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    expect(confirm).toHaveBeenCalledWith(
      `Approve this variance?\n\nCoin Gold Lira: system says 10, you counted 8 — short by 2.\n\nApproving will decrease on-hand quantity from 10 to 8 (−2). A "lost / shrinkage" adjustment will be recorded.\n\nThis writes a permanent adjustment to the audit ledger.`,
    );
  });
});

describe("stock-take detail: review lines name the unit", () => {
  afterEach(() => vi.restoreAllMocks());

  it("review lines name the coin, not ref_coin…: the name in the table and in the approval prompt, the short id only as a fallback", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const lines = take({
      status: "SUBMITTED", submitted_at: STARTED,
      lines: [
        line({ id: "l1" }),
        line({ id: "l2", ref_type: "OUNCE_STOCK", ref_id: OUNCE_ID, counted_qty: 4, expected_qty_at_submit: 3, variance: 1 }),
        line({ id: "l3", ref_id: INACTIVE_COIN_ID }),
        line({ id: "l4", ref_id: "ffff0000-0000-4000-8000-0000000000ff" }),
      ],
    });
    renderPage("en", lines);
    for (const name of ["Gold Lira", "1oz Bar", "Retired Lira", "ffff0000…"]) expect(screen.getAllByText(name).length, name).toBeGreaterThan(0);
    expect(screen.queryByText(`${COIN_ID.slice(0, 8)}…`)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    expect(confirm.mock.calls[0][0]).toContain("Coin Gold Lira: system says 10");
  });

  it("closed take: the rejected and resolved lines are named too", () => {
    renderPage("en", take({
      status: "CLOSED", submitted_at: STARTED, closed_at: CLOSED,
      lines: [
        line({ id: "l1", resolution: "REJECTED", rejection_reason: "counted twice, still short" }),
        line({ id: "l2", ref_type: "OUNCE_STOCK", ref_id: OUNCE_ID, resolution: "APPROVED" }),
      ],
    }));
    expect(screen.getAllByText("Gold Lira").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1oz Bar").length).toBeGreaterThan(0);
    expect(screen.queryByText(`${COIN_ID.slice(0, 8)}…`)).toBeNull();
  });
});

describe("stock-take detail: products are counted too", () => {
  const PRODUCT_ID = "9a0d0000-0000-4000-8000-000000000009";
  const ring = { id: PRODUCT_ID, code: "FN-21K-0002", name_en: "Test Ring", on_hand_qty: 4 };
  // the mocked useSWR reads byKey[key]; an array key reads as its comma-joined string
  const countedKey = `stock-take-products,${PRODUCT_ID}`;
  beforeEach(() => api.post.mockClear());

  it("a scanned code finds the product; its count is saved as a PRODUCT line", async () => {
    renderPage("en", take({}), { "/products?search=FN-21K-0002&page_size=20": { items: [ring], total: 1 } });
    const box = screen.getByLabelText("Scan or type a product code or name");
    fireEvent.change(box, { target: { value: " FN-21K-0002 " } });
    fireEvent.submit(box.closest("form") as HTMLFormElement);
    expect(screen.getByText("Test Ring")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Counted quantity for Test Ring"), { target: { value: "3" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save count" })));
    expect(api.post).toHaveBeenCalledWith(`/stock-takes/${TAKE_ID}/lines`, { ref_type: "PRODUCT", ref_id: PRODUCT_ID, counted_qty: 3 });
  });

  it("says so when nothing matches", () => {
    renderPage("en", take({}), { "/products?search=nope&page_size=20": { items: [], total: 0 } });
    const box = screen.getByLabelText("Scan or type a product code or name");
    fireEvent.change(box, { target: { value: "nope" } });
    fireEvent.submit(box.closest("form") as HTMLFormElement);
    expect(screen.getByText('No product matches "nope".')).toBeInTheDocument();
  });

  it("a counted product stays on screen with its saved count", () => {
    renderPage("en", take({ lines: [line({ ref_type: "PRODUCT", ref_id: PRODUCT_ID, counted_qty: 2 })] }), { [countedKey]: [ring] });
    expect(screen.getByText("Test Ring")).toBeInTheDocument();
    expect(screen.getByLabelText("Counted quantity for Test Ring")).toHaveValue(2);
  });

  it("the review names a product line, in the table and the approval prompt", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage("en", take({ status: "SUBMITTED", submitted_at: STARTED, lines: [line({ ref_type: "PRODUCT", ref_id: PRODUCT_ID })] }), { [countedKey]: [ring] });
    expect(screen.getAllByText("Test Ring").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(confirm.mock.calls[0][0]).toContain("Product Test Ring: system says 10");
    confirm.mockRestore();
  });

  it("the product section is in Arabic on the Arabic screen", () => {
    const { container } = renderPage("ar", take({}));
    expect(screen.getByLabelText(ar.stockTake.productSearchLabel)).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });
});

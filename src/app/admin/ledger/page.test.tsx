import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import LedgerPage from "@/app/admin/ledger/page";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

const swr = vi.hoisted(() => ({ data: undefined as unknown, keys: [] as string[] }));
vi.mock("swr", () => ({
  default: (key: string) => {
    swr.keys.push(key);
    return { data: swr.data, error: undefined, isLoading: false, isValidating: false, mutate: vi.fn() };
  },
}));
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), apiFetcher: vi.fn(), api }));

const REF_ID = "7b1e4c90-55aa-4d2f-9c11-0a1b2c3d4e5f";
const ACTOR_ID = "c0ffee12-0000-4000-8000-000000000001";
// A real SUPPLIER_PAYMENT_GOLD payload, with the names the API adds.
const entry = {
  id: "e1", event_type: "SUPPLIER_PAYMENT_GOLD", actor_user_id: ACTOR_ID, actor_name: "Fawaz", occurred_at: "2026-09-05T10:00:00Z",
  ref_type: "supplier_payment", ref_id: REF_ID, ref_label: "Abu Ali Gold", created_at: "2026-09-05T10:00:00Z",
  payload: {
    supplier_id: "s1", karat: "K21", amount_grams: "10.000", lots_consumed: { K21: "10.000" },
    balance_before: "10.000", balance_after: "0.000", notes: "",
  },
};
const ledger = { items: [entry], total: 120, page: 1, page_size: 50 };
// The shapes below are what GET /inventory/reconcile returns: the karat is
// already prefixed ("K21"), and discord_alerted is only ever true when drift
// was found AND the request asked for an alert.
const clean = { drift_count: 0, discord_alerted: false, supplier_balance_drifts: [] };
const drifted = {
  drift_count: 2,
  discord_alerted: true,
  supplier_balance_drifts: [
    { supplier_id: "s1", supplier_name: "Abu Ali Gold", unit: "CASH", karat: null, stored: "100.00", computed: "90.00", drift: "10.00" },
    { supplier_id: "s1", supplier_name: "Abu Ali Gold", unit: "GOLD", karat: "K21", stored: "5.000", computed: "4.000", drift: "1.000" },
  ],
};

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

// Left as-is on purpose: names are data, and Discord is a product name inside an Arabic sentence.
const DATA: (string | RegExp)[] = ["Abu Ali Gold", "Fawaz", "Discord"];

function renderPage(lang: "en" | "ar") {
  return render(<LanguageProvider initialLang={lang}><LedgerPage /></LanguageProvider>);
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

describe("inventory ledger labels and i18n (NEX-64)", () => {
  beforeEach(() => {
    swr.data = ledger;
    swr.keys = [];
    api.get.mockReset();
  });

  it("every filter is reachable by its label, and the label's control is the field", () => {
    renderPage("en");
    const l = en.inventoryLedger;
    expectLabelled(l.eventType, "SELECT");
    expectLabelled(l.refType, "SELECT");
    expect(expectLabelled(l.refId, "INPUT")).toHaveAttribute("placeholder", l.refIdPlaceholder);
  });

  it("the filters list every event and reference type by name, and filter on the code", () => {
    renderPage("ar");
    const l = ar.inventoryLedger;
    const options = (label: string) => within(screen.getByLabelText(label)).getAllByRole("option").slice(1); // after "any"
    const events = options(l.eventType);
    expect(events).toHaveLength(Object.keys(en.inventoryLedger.events).length);
    expect(events.find((o) => o.getAttribute("value") === "STOCK_TAKE_LINE_APPROVED")).toHaveTextContent(l.events.STOCK_TAKE_LINE_APPROVED);
    const refs = options(l.refType);
    expect(refs.find((o) => o.getAttribute("value") === "stock_take_line")).toHaveTextContent(l.refTypes.stock_take_line);
    fireEvent.change(screen.getByLabelText(l.refType), { target: { value: "gold_lot" } });
    expect(swr.keys.at(-1)).toContain("ref_type=gold_lot");
  });

  it("filters by the event code behind the chosen name", () => {
    renderPage("ar");
    fireEvent.change(screen.getByLabelText(ar.inventoryLedger.eventType), { target: { value: "MELT" } });
    expect(swr.keys.at(-1)).toContain("event_type=MELT");
    expect(screen.getByRole("button", { name: ar.inventoryLedger.resetFilters })).toBeInTheDocument();
  });

  it("renders the browser in Arabic with no English left behind", () => {
    const { container } = renderPage("ar");
    const l = ar.inventoryLedger;
    expect(screen.getByRole("heading", { name: l.title })).toBeInTheDocument();
    expect(screen.getByText(l.reconcileTitle)).toBeInTheDocument();
    for (const header of [l.colDetails, l.colEvent, l.colRef, l.colActor, l.colOccurred]) {
      expect(screen.getByRole("columnheader", { name: header }), header).toBeInTheDocument();
    }
    for (const text of [l.eventType, l.refType, l.refId]) expectLabelled(text, text === l.refId ? "INPUT" : "SELECT");
    expect(screen.getAllByRole("option", { name: l.any })).toHaveLength(2);
    expect(screen.getByText(l.pageSummary(1, 3, 120))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: l.prev })).toBeDisabled();
    expect(screen.getByRole("button", { name: l.next })).toBeEnabled();
    expect(screen.getByRole("button", { name: new RegExp(l.alertOff) })).toHaveAttribute("title", l.alertToggleTitle);
    // The date follows the app language (Arabic month name, Western digits).
    expect(screen.getByText(/أيلول|سبتمبر/)).toBeInTheDocument();

    for (const english of ["Audit ledger", "Check supplier balances", "Event type", "Ref type", "Ref id", "Event", "Ref", "Actor", "Occurred", "any", "Silent", "Run check", "← Prev", "Next →"]) {
      expect(screen.queryByText(english), english).toBeNull();
    }
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it("the no-English check is not vacuous: it flags the English render", () => {
    const { container } = renderPage("en");
    expect(englishLeft(container, DATA)).toEqual(expect.arrayContaining(["Audit ledger", "Event type", "exact UUID", "Run check", "Next →"]));
  });

  it("explains the balance check in plain words, with no table name", () => {
    renderPage("ar");
    expect(screen.getByText(ar.inventoryLedger.reconcileHelp)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/supplier_balances|\{table\}/);
  });

  it("names the event, the thing and the person instead of codes and ids", () => {
    const { container } = renderPage("ar");
    const l = ar.inventoryLedger;
    const row = screen.getByText(l.events.SUPPLIER_PAYMENT_GOLD, { selector: "span" }).closest("tr") as HTMLElement;
    expect(row).toHaveTextContent(l.refTypes.supplier_payment);
    expect(row).toHaveTextContent("Abu Ali Gold");
    expect(row).toHaveTextContent("Fawaz");
    expect(container.textContent).not.toContain("SUPPLIER_PAYMENT_GOLD");
    expect(container.textContent).not.toContain(REF_ID.slice(0, 12));
    expect(container.textContent).not.toContain(ACTOR_ID.slice(0, 8));
  });

  it("shows the details as a translated list, ids left to the technical details", () => {
    const { container } = renderPage("ar");
    const l = ar.inventoryLedger;
    fireEvent.click(screen.getByText(l.events.SUPPLIER_PAYMENT_GOLD, { selector: "span" }));
    const list = container.querySelector("dl") as HTMLElement;
    const pairs = Array.from(list.querySelectorAll("dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(pairs).toEqual([
      [l.fields.karat, "21K"],
      [l.fields.amount_grams, "10.000"],
      [l.fields.lots_consumed, "21K: 10.000"],
      [l.fields.balance_before, "10.000"],
      [l.fields.balance_after, "0.000"],
      [l.fields.notes, "—"],
    ]);
    expect(list.textContent).not.toContain("s1"); // supplier_id
    const raw = screen.getByText(l.technicalDetails).closest("details") as HTMLElement;
    expect(raw.querySelector("pre")).toHaveTextContent(`"ref_id": "${REF_ID}"`);
    expect(raw.querySelector("pre")).toHaveTextContent('"amount_grams": "10.000"');
  });

  it("an edit shows each changed field as before → after, codes and booleans in words", () => {
    swr.data = { ...ledger, items: [{ ...entry, event_type: "PRODUCT_UPDATED", ref_type: "product", payload: { diff: { is_active: { from: true, to: false }, status: { from: "AVAILABLE", to: "SOLD" } } } }] };
    const { container } = renderPage("ar");
    const l = ar.inventoryLedger;
    fireEvent.click(screen.getByText(l.events.PRODUCT_UPDATED, { selector: "span" }));
    const pairs = Array.from(container.querySelectorAll("dl dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(pairs).toEqual([
      [l.fields.is_active, `${l.yes} → ${l.no}`],
      ["status", `${l.values.AVAILABLE} → ${l.values.SOLD}`], // an unknown field keeps its key
    ]);
  });

  it("falls back to the code and short ids when there is no name", () => {
    swr.data = { ...ledger, items: [{ ...entry, event_type: "NEW_THING", actor_name: null, ref_label: null }] };
    renderPage("en");
    const row = screen.getByText("NEW_THING").closest("tr") as HTMLElement;
    expect(screen.getByText("NEW_THING")).toHaveClass("font-mono");
    expect(row).toHaveTextContent(`${REF_ID.slice(0, 12)}…`);
    expect(row).toHaveTextContent(`${ACTOR_ID.slice(0, 8)}…`);
  });

  it("reports drifts in Arabic, with the unit labels translated", async () => {
    api.get.mockResolvedValue(drifted);
    const { container } = renderPage("ar");
    const l = ar.inventoryLedger;
    fireEvent.click(screen.getByRole("button", { name: l.alertOff })); // switch the alert option on
    fireEvent.click(screen.getByRole("button", { name: l.runReconcile }));
    expect(await screen.findByText(l.driftsDetected(2))).toBeInTheDocument();
    expect(api.get).toHaveBeenLastCalledWith("/inventory/reconcile?alert=true");
    expect(screen.getByText(l.discordAlerted)).toBeInTheDocument();
    const drifts = screen.getAllByRole("table")[0];
    for (const header of [l.colSupplier, l.colUnit, l.colStored, l.colComputed, l.colDrift]) {
      expect(within(drifts).getByRole("columnheader", { name: header }), header).toBeInTheDocument();
    }
    expect(within(drifts).getByText(l.unitCash)).toBeInTheDocument();
    // The karat arrives as "K21": one K, in both languages.
    expect(within(drifts).getByText("ذهب K21")).toBeInTheDocument();
    expect(drifts.textContent).not.toContain("KK");
    expect(within(drifts).queryByText("CASH")).toBeNull();
    expect(englishLeft(container, DATA)).toEqual([]);
    expect(physicalClasses(container)).toEqual([]);
  });

  it("names a gold drift row with a single K in English too", async () => {
    api.get.mockResolvedValue({ ...drifted, discord_alerted: false }); // the alert option is off for this run
    renderPage("en");
    fireEvent.click(screen.getByRole("button", { name: en.inventoryLedger.runReconcile }));
    expect(await screen.findByText("GOLD K21")).toBeInTheDocument();
    expect(screen.getByText("CASH")).toBeInTheDocument();
    expect(screen.queryByText(/KK21/)).toBeNull();
  });

  it("says 'no alert needed' only when the clean run was asked to alert", async () => {
    api.get.mockResolvedValue(clean);
    const { container } = renderPage("ar");
    const l = ar.inventoryLedger;

    // Alert option off: the run is clean and there is nothing to say about alerts.
    fireEvent.click(screen.getByRole("button", { name: l.runReconcile }));
    expect(await screen.findByText(l.allReconciled)).toBeInTheDocument();
    expect(api.get).toHaveBeenLastCalledWith("/inventory/reconcile?alert=false");
    expect(screen.queryByText(l.noAlertNeeded)).toBeNull();

    // Alert option on: the server answers the same (it never alerts without drift).
    fireEvent.click(screen.getByRole("button", { name: l.alertOff }));
    fireEvent.click(screen.getByRole("button", { name: l.runReconcile }));
    expect(await screen.findByText(l.noAlertNeeded)).toBeInTheDocument();
    expect(api.get).toHaveBeenLastCalledWith("/inventory/reconcile?alert=true");
    expect(screen.getByText(l.noAlertNeeded)).toHaveClass("ms-2");
    expect(physicalClasses(container)).toEqual([]);

    // The note describes the run on screen, not where the switch is now.
    fireEvent.click(screen.getByRole("button", { name: l.alertOn }));
    expect(screen.getByText(l.noAlertNeeded)).toBeInTheDocument();
  });

  it("reports a failed reconcile in Arabic", async () => {
    api.get.mockRejectedValueOnce("offline");
    renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.inventoryLedger.runReconcile }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.inventoryLedger.reconcileFailed);
  });

  it("follows the reading direction: logical utilities only, and the row chevron flips", () => {
    const { container } = renderPage("ar");
    expect(physicalClasses(container)).toEqual([]);
    expect(screen.getByRole("columnheader", { name: ar.inventoryLedger.colEvent })).toHaveClass("text-start");
    expect(container.querySelector("svg.lucide-chevron-right")).toHaveClass("rtl:rotate-180");
    container.querySelectorAll("svg[class*='lucide-arrow-'], svg[class*='lucide-chevron-left'], svg[class*='lucide-chevron-right'], svg[class*='lucide-toggle-']").forEach((icon) => expect(icon).toHaveClass("rtl:rotate-180"));
    // Expanded, the chevron points down in either direction.
    fireEvent.click(screen.getByText(ar.inventoryLedger.events.SUPPLIER_PAYMENT_GOLD, { selector: "span" }));
    expect(container.querySelector("svg.lucide-chevron-down")).not.toHaveClass("rtl:rotate-180");
  });

  it("translates the empty state", () => {
    swr.data = { items: [], total: 0, page: 1, page_size: 50 };
    renderPage("ar");
    expect(screen.getByText(ar.inventoryLedger.noEvents)).toBeInTheDocument();
  });
});

describe("the inventoryLedger namespace is translated, not English placeholders", () => {
  it("every ar.inventoryLedger key differs from English and is written in Arabic", () => {
    const english = new Map(leaves(en.inventoryLedger, "inventoryLedger"));
    const untranslated = leaves(ar.inventoryLedger, "inventoryLedger")
      .filter(([path, value]) => value === english.get(path) || !/[؀-ۿ]/.test(value))
      .map(([path]) => path);
    expect(untranslated).toEqual([]);
  });

  it("unitGold takes the karat as the API sends it and never doubles the K", () => {
    expect(en.inventoryLedger.unitGold("K21")).toBe("GOLD K21");
    expect(ar.inventoryLedger.unitGold("K21")).toBe("ذهب K21");
    expect(en.inventoryLedger.unitGold(null)).toBe("GOLD");
    expect(ar.inventoryLedger.unitGold(null)).toBe("ذهب");
  });

});

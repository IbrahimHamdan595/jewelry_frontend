import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import CustomersPage from "@/app/admin/customers/page";
import CustomerDetailPage from "@/app/admin/customers/[id]/page";
import { LanguageProvider } from "@/context/LanguageContext";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "cu1" }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const swr = vi.hoisted(() => ({ keys: [] as string[], byKey: {} as Record<string, unknown>, mutate: vi.fn() }));
vi.mock("swr", () => ({
  default: (key: string) => {
    swr.keys.push(key);
    const data = key.startsWith("/customers?") ? swr.byKey.list : swr.byKey[key];
    return { data, error: undefined, isLoading: false, isValidating: false, mutate: swr.mutate };
  },
}));
const api = vi.hoisted(() => ({ patch: vi.fn<(p: string, b?: unknown) => Promise<unknown>>(() => Promise.resolve({})) }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api, apiFetcher: vi.fn() }));

// CustomerListOut / CustomerDetailOut as the API sends them (app/schemas/customer.py).
const row = {
  id: "cu1", name: "Rania Haddad", phone: "03 123 456", email: "rania@x.com", created_at: "2026-10-01T09:00:00Z",
  paid_orders: 2, pending_orders: 1, cancelled_orders: 1, total_spent: "2450.00", avg_order_value: "1225.00",
  last_order_at: "2026-11-06T10:00:00Z",
};
const detail = {
  id: "cu1", name: "Rania Haddad", phone: "03 123 456", email: "rania@x.com", notes: "likes 21K bangles",
  created_at: "2026-10-01T09:00:00Z", created_by_name: "Showroom",
  stats: { paid_orders: 2, pending_orders: 1, cancelled_orders: 1, total_spent: "2450.00", avg_order_value: "1225.00", last_order_at: "2026-11-06T10:00:00Z" },
  top_items: [
    { product_code: "R-18", product_name: "Solitaire Ring", item_kind: "PRODUCT", karat: "K18", orders: 3, bought_qty: 1, not_bought_qty: 3, last_at: "2026-11-06T10:00:00Z" },
    { product_code: "C-21", product_name: "Lira", item_kind: "COIN", karat: "K21", orders: 1, bought_qty: 2, not_bought_qty: 0, last_at: "2026-11-01T10:00:00Z" },
  ],
  categories: [{ key: "Rings", label_en: "Rings", label_ar: "خواتم", bought_qty: 1, not_bought_qty: 3 }],
  karats: [{ key: "K18", label_en: "K18", label_ar: null, bought_qty: 1, not_bought_qty: 3 }],
  orders: [{ id: "o1", order_number: "ORD-20261106-001", status: "PENDING", payment_method: null, total_usd: "900.00", item_count: 1, created_at: "2026-11-06T10:00:00Z", paid_at: null }],
};

const inLang = (ui: React.ReactNode, lang: "en" | "ar" = "en") => render(<LanguageProvider initialLang={lang}>{ui}</LanguageProvider>);
const lastListKey = () => [...swr.keys].reverse().find((k) => k.startsWith("/customers?"))!;

beforeEach(() => {
  swr.keys = [];
  swr.byKey = { list: { items: [row], total: 1 }, "/customers/cu1": detail };
  swr.mutate.mockClear();
  api.patch.mockReset();
  api.patch.mockResolvedValue(detail);
});

describe("customers list", () => {
  it("shows each customer's orders, spend and last order, linked to their profile", () => {
    inLang(<CustomersPage />);
    const r = screen.getByRole("row", { name: /Rania Haddad/ });
    expect(r).toHaveTextContent("03 123 456");
    expect(r).toHaveTextContent("$2,450.00");
    expect(within(r).getByRole("link", { name: en.customers.view })).toHaveAttribute("href", "/admin/customers/cu1");
  });

  it("searches and sorts on the server", () => {
    inLang(<CustomersPage />);
    fireEvent.change(screen.getByLabelText(en.customers.searchLabel), { target: { value: "03 12" } });
    fireEvent.change(screen.getByLabelText(en.customers.sortLabel), { target: { value: "spent" } });
    const params = new URLSearchParams(lastListKey().split("?")[1]);
    expect(params.get("search")).toBe("03 12");
    expect(params.get("sort")).toBe("spent");
    expect(params.get("page")).toBe("1");
  });

  it("an empty shop says so", () => {
    swr.byKey.list = { items: [], total: 0 };
    inLang(<CustomersPage />);
    expect(screen.getByText(en.customers.empty)).toBeInTheDocument();
  });

  it("Arabic headings and sort options", () => {
    inLang(<CustomersPage />, "ar");
    expect(screen.getByRole("heading", { name: ar.customers.title })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: ar.customers.sorts.spent })).toBeInTheDocument();
  });
});

describe("customer profile", () => {
  it("shows who they are, how they buy, and their notes", () => {
    inLang(<CustomerDetailPage />);
    expect(screen.getByRole("heading", { name: "Rania Haddad" })).toBeInTheDocument();
    expect(screen.getByText(/added by Showroom/)).toBeInTheDocument();
    expect(screen.getByText(en.customers.statSpent).nextElementSibling).toHaveTextContent("$2,450.00");
    expect(screen.getByText(en.customers.statPaid).nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("likes 21K bangles")).toBeInTheDocument();
  });

  it("shows what they are interested in: on how many orders, bought, and not bought", () => {
    inLang(<CustomerDetailPage />);
    const ring = screen.getByRole("row", { name: /Solitaire Ring/ });
    const cells = within(ring).getAllByRole("cell").map((c) => c.textContent);
    expect(cells.slice(1, 5)).toEqual(["K18", "3", "1", "3"]);
    expect(screen.getByText(en.customers.categoriesTitle)).toBeInTheDocument();
    expect(screen.getByText("Rings")).toBeInTheDocument();
  });

  it("Arabic shows the category's Arabic name", () => {
    inLang(<CustomerDetailPage />, "ar");
    expect(screen.getByText("خواتم")).toBeInTheDocument();
  });

  it("lists their orders with status, each linked", () => {
    inLang(<CustomerDetailPage />);
    const o = screen.getByRole("row", { name: /ORD-20261106-001/ });
    expect(o).toHaveTextContent(en.orders.status.PENDING);
    expect(within(o).getByRole("link")).toHaveAttribute("href", "/admin/orders/o1");
  });

  it("editing asks before saving, then saves what was typed", async () => {
    inLang(<CustomerDetailPage />);
    fireEvent.click(screen.getByRole("button", { name: en.customers.edit }));
    fireEvent.change(screen.getByLabelText(en.customers.fields.name), { target: { value: "Rania H." } });
    fireEvent.click(screen.getByRole("button", { name: en.common.save }));
    const dialog = screen.getByRole("alertdialog", { name: en.confirm.customerSaveTitle });
    expect(dialog).toHaveTextContent(en.confirm.customerSaveMessage("Rania H."));
    expect(api.patch).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: en.confirm.saveConfirm }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/customers/cu1", {
      name: "Rania H.", phone: "03 123 456", email: "rania@x.com", notes: "likes 21K bangles",
    }));
  });

  it("saying no keeps the edit open and sends nothing", () => {
    inLang(<CustomerDetailPage />);
    fireEvent.click(screen.getByRole("button", { name: en.customers.edit }));
    fireEvent.click(screen.getByRole("button", { name: en.common.save }));
    fireEvent.click(screen.getByRole("button", { name: en.confirm.keep }));
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByLabelText(en.customers.fields.name)).toBeInTheDocument();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PosModeTabs } from "@/components/pos/PosModeTabs";
import { LanguageProvider } from "@/context/LanguageContext";
import ar from "@/i18n/ar";
import en from "@/i18n/en";
import type { Role } from "@/types/api";

const nav = vi.hoisted(() => ({ pathname: "/pos" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

function signIn(role: Role | null) {
  if (role) sessionStorage.setItem("mz_user", JSON.stringify({ id: "u", email: "u@x", name: "U", role, is_active: true }));
  else sessionStorage.removeItem("mz_user");
}

const renderTabs = (lang: "en" | "ar") => render(<LanguageProvider initialLang={lang}><PosModeTabs /></LanguageProvider>);

describe("PosModeTabs (NEX-64)", () => {
  beforeEach(() => {
    nav.pathname = "/pos";
    signIn("CASHIER");
  });

  it("Arabic: every tab is named in Arabic, with the wording the rest of the app uses", async () => {
    const { container } = renderTabs("ar");
    expect(await screen.findByRole("link", { name: ar.cashier.title })).toHaveAttribute("href", "/pos/cashier");
    expect(screen.getByRole("link", { name: ar.orders.tabSell })).toHaveAttribute("href", "/pos");
    expect(screen.getByRole("link", { name: ar.posBuyback.eyebrow })).toHaveAttribute("href", "/pos/buyback");
    expect(container.textContent).not.toMatch(/[A-Za-z]/);
  });

  it("English reads as it did: SELL and BUY BACK (the tabs are set in capitals), plus the cashier desk", async () => {
    renderTabs("en");
    await screen.findByRole("link", { name: en.cashier.title });
    const [sell, cashier, buyBack] = screen.getAllByRole("link");
    expect(sell).toHaveTextContent("Sell");
    expect(cashier).toHaveTextContent(/^cashier$/i);
    expect(buyBack).toHaveTextContent(/^buy back$/i);
    for (const tab of [sell, cashier, buyBack]) expect(tab).toHaveClass("uppercase");
  });

  it.each([
    ["/pos", 0],
    ["/pos/cashier", 1],
    ["/pos/buyback", 2],
  ])("on %s the right tab is the highlighted one", async (pathname, active) => {
    nav.pathname = pathname;
    renderTabs("ar");
    await screen.findByRole("link", { name: ar.cashier.title });
    const tabs = screen.getAllByRole("link");
    tabs.forEach((tab, i) => {
      if (i === active) expect(tab).toHaveClass("bg-gold");
      else expect(tab).not.toHaveClass("bg-gold");
    });
  });

  it("showroom staff see only the till: no cashier desk, no buyback", async () => {
    signIn("SALES");
    renderTabs("en");
    // Give the mount effect its turn, then check nothing else appeared.
    await screen.findByRole("link", { name: en.orders.tabSell });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("the accountant keeps the till and buyback but not the cashier desk", async () => {
    signIn("ACCOUNTANT");
    renderTabs("en");
    await screen.findByRole("link", { name: en.posBuyback.eyebrow });
    expect(screen.queryByRole("link", { name: en.cashier.title })).toBeNull();
  });

  it.each([
    ["ADMIN", "/admin/dashboard"],
    ["ACCOUNTANT", "/admin/accounting"],
  ] as const)("%s gets a way back to the back office (%s)", async (role, href) => {
    signIn(role);
    renderTabs("en");
    expect(await screen.findByRole("link", { name: en.nav.admin })).toHaveAttribute("href", href);
  });

  it("a cashier has no back office tab", async () => {
    renderTabs("en");
    await screen.findByRole("link", { name: en.cashier.title });
    expect(screen.queryByRole("link", { name: en.nav.admin })).toBeNull();
  });

  it("before the user is known, only Sell is offered", () => {
    signIn(null);
    renderTabs("en");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

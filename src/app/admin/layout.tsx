"use client";
import { Ltr } from "@/components/shared/Ltr";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Package, QrCode, ShoppingCart,
  TrendingUp, Settings, LogOut, Gem, Tag, Boxes, Truck, Wallet, Menu, X, Scale,
  ClipboardCheck, BookOpen, ScrollText, Banknote, Users, ChevronDown, ArrowLeft,
} from "lucide-react";
import { logout, getStoredUser } from "@/lib/auth";
import { canAccess, homeFor } from "@/lib/access";
import { accountingGroups } from "@/components/accounting/nav";
import { cn } from "@/lib/utils";
import { useLang } from "@/context/LanguageContext";
import { LanguageSwitcher } from "@/components/shared/LanguageSwitcher";

// Detail pages that already carry their own labelled way back ("All customers", "Back to <supplier>"…): no second one in the header.
const OWN_BACK_LINK = [/^\/admin\/customers\/[^/]+$/, /^\/admin\/suppliers\/[^/]+(\/purchases\/new)?$/, /^\/admin\/stock-take\/[^/]+$/];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<ReturnType<typeof getStoredUser>>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { t, isRTL } = useLang();
  // Sections the user opened or closed by hand; the rest are closed, except the one holding the current page.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  // Once the user has moved off the page the admin opened on, the browser's back stays inside the admin.
  // (A flag, not a count: React's dev double-run of effects would count the first page twice.)
  const [entryPath] = useState(pathname);
  const movedOn = useRef(false);

  useEffect(() => { setUser(getStoredUser()); }, []);
  useEffect(() => {
    setSidebarOpen(false);
    if (pathname !== entryPath) movedOn.current = true;
  }, [pathname, entryPath]);
  // Escape closes the mobile drawer, like its close button and its backdrop.
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSidebarOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sidebarOpen]);

  // Grouped by the shop's work: selling, the stock on hand, buying it in, the books. Settings stands alone.
  const ALL_SECTIONS = [
    { id: "sales", title: t.nav.groupSales, items: [
      { href: "/admin/dashboard", icon: LayoutDashboard, label: t.nav.dashboard },
      { href: "/admin/orders", icon: ShoppingCart, label: t.nav.orders },
      // The till-side cashier desk (pending orders → paid). Lives under /pos.
      { href: "/pos/cashier", icon: Banknote, label: t.nav.cashierDesk },
      { href: "/admin/customers", icon: Users, label: t.nav.customers },
    ] },
    { id: "stock", title: t.nav.groupStock, items: [
      { href: "/admin/products", icon: Package, label: t.nav.products },
      { href: "/admin/categories", icon: Tag, label: t.nav.categories },
      { href: "/admin/qr-labels", icon: QrCode, label: t.nav.qrLabels },
      { href: "/admin/inventory", icon: Boxes, label: t.nav.inventory },
      { href: "/admin/stock-take", icon: ClipboardCheck, label: t.nav.stockTake },
      { href: "/admin/ledger", icon: ScrollText, label: t.nav.auditLedger },
    ] },
    { id: "purchasing", title: t.nav.groupPurchasing, items: [
      { href: "/admin/suppliers", icon: Truck, label: t.nav.suppliers },
      { href: "/admin/accounts-payable", icon: Wallet, label: t.nav.accountsPayable },
    ] },
    { id: "finance", title: t.nav.groupFinance, items: [
      { href: "/admin/accounting", icon: BookOpen, label: t.nav.accounting },
      { href: "/admin/zakat", icon: Scale, label: t.nav.zakat },
      { href: "/admin/gold-price", icon: TrendingUp, label: t.nav.goldPrice },
    ] },
    { id: "settings", title: null, items: [
      { href: "/admin/settings", icon: Settings, label: t.nav.settings },
    ] },
  ];
  // Middleware is the gate; this just keeps the sidebar honest so an accountant
  // never sees a link that would bounce them (nor a heading with nothing under it).
  // Before the user is read from sessionStorage (one hydration frame) show nothing rather than everything.
  // The accountant works only in the books, so their sidebar is the accounting app's own menu, not the admin's with holes.
  const accountantMenu = user?.role === "ACCOUNTANT";
  const SECTIONS = !user ? []
    : accountantMenu
      ? [
          { id: "acct-home", title: null, items: [{ href: "/admin/accounting", icon: LayoutDashboard, label: t.nav.dashboard }] },
          ...accountingGroups(t.accounting.landing, user.role).map((g) => ({
            id: g.key, title: g.title, items: g.links.map((c) => ({ href: c.href, icon: c.icon, label: c.title })),
          })),
        ]
      : ALL_SECTIONS
          .map((sec) => ({ ...sec, items: sec.items.filter((n) => canAccess(user.role, n.href)) }))
          .filter((sec) => sec.items.length > 0);
  const NAV = SECTIONS.flatMap((sec) => sec.items);
  // The deepest link holding this page: on /admin/accounting/journal that is Journal entries, not the accounting home.
  const activeHref = NAV.map((n) => n.href)
    .filter((href) => pathname === href || pathname.startsWith(href + "/"))
    .sort((x, y) => y.length - x.length)[0];
  const home = (user && homeFor(user.role)) ?? "/admin/dashboard";

  // Back to the previous admin page; opened directly (nothing to go back to), up to the section's own page.
  const showBack = pathname !== home && !OWN_BACK_LINK.some((re) => re.test(pathname));
  function goBack() {
    if (movedOn.current) return router.back();
    const sectionHome = pathname.split("/").slice(0, 3).join("/");
    // /admin/inventory only redirects to its first tab, so an inventory tab has no page above it but the dashboard
    const atTop = sectionHome === pathname || sectionHome === "/admin/inventory";
    router.push(atTop ? home : sectionHome);
  }

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const SidebarContent = (
    <>
      <div className="h-16 flex items-center px-6 border-b border-white/10 gap-2 shrink-0">
        <Gem className="text-gold w-5 h-5 shrink-0" />
        <span className="font-serif text-gold tracking-widest text-lg">{t.appName}</span>
        {/* Close button — mobile only */}
        <button
          className="ms-auto md:hidden text-white/40 hover:text-white"
          onClick={() => setSidebarOpen(false)}
          aria-label={t.nav.closeMenu}
        >
          <X className="w-5 h-5" aria-hidden />
        </button>
      </div>

      <nav className="flex-1 py-4 px-3 overflow-y-auto">
        {SECTIONS.map(({ id, title, items }, i) => {
          // The accountant's menu is short and is their whole app: every group starts open.
          const open = !title || (toggled[id] ?? (accountantMenu || items.some((n) => n.href === activeHref)));
          return (
          <div
            key={id}
            role="group"
            aria-labelledby={title ? `nav-group-${id}` : undefined}
            className={cn(i > 0 && (title ? "mt-2" : "mt-3 pt-3 border-t border-white/10"))}
          >
            {title && (
              <button
                type="button"
                id={`nav-group-${id}`}
                aria-expanded={open}
                aria-controls={`nav-items-${id}`}
                onClick={() => setToggled((prev) => ({ ...prev, [id]: !open }))}
                // letter-spacing breaks Arabic joining, so the tracked small caps are for Latin only
                className={cn(
                  "w-full flex items-center justify-between px-3 py-2 rounded text-[11px] font-medium text-white/50 hover:text-white/80 hover:bg-white/5 transition-colors",
                  !isRTL && "uppercase tracking-widest",
                )}
              >
                {title}
                <ChevronDown className={cn("w-3.5 h-3.5 shrink-0 transition-transform duration-200", !open && (isRTL ? "rotate-90" : "-rotate-90"))} aria-hidden />
              </button>
            )}
            <div id={`nav-items-${id}`} hidden={!open} className="space-y-0.5 mt-0.5">
              {items.map(({ href, icon: Icon, label }) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded text-sm transition-colors",
                    href === activeHref
                      ? "bg-gold/15 text-gold"
                      : "text-white/60 hover:text-white hover:bg-white/5"
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                </Link>
              ))}
            </div>
          </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-gold/20 flex items-center justify-center text-gold text-xs font-bold shrink-0">
            {user?.name?.[0] ?? "A"}
          </div>
          <div className="min-w-0">
            <div className="text-white text-xs font-medium truncate">{user?.name ?? t.nav.admin}</div>
            <div className="text-white/40 text-[10px] truncate"><Ltr>{user?.email}</Ltr></div>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 text-white/40 hover:text-white/70 text-xs w-full transition-colors"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {t.nav.signOut}
        </button>
      </div>
    </>
  );

  return (
    <div className={"flex h-screen bg-admin-canvas overflow-hidden"}>

      {/* Mobile overlay backdrop. Not a control: it only catches a tap outside
          the drawer. The close button and Escape are the keyboard path. */}
      {sidebarOpen && (
        <div
          role="presentation"
          className="fixed inset-0 bg-black/50 z-20 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — always visible on md+, drawer on mobile */}
      <aside
        className={cn(
          "fixed inset-y-0 z-30 w-64 bg-admin-sidebar flex flex-col transition-transform duration-200",
          "md:static md:translate-x-0 md:w-60 md:shrink-0",
          isRTL ? "right-0" : "left-0",
          sidebarOpen
            ? "translate-x-0"
            : isRTL
              ? "translate-x-full md:translate-x-0"
              : "-translate-x-full md:translate-x-0"
        )}
      >
        {SidebarContent}
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <header className="h-16 bg-white border-b border-gray-200 flex items-center px-4 md:px-6 shrink-0 gap-3">
          {/* Hamburger — mobile only */}
          <button
            className="md:hidden text-gray-500 hover:text-gray-800 transition-colors shrink-0"
            onClick={() => setSidebarOpen(true)}
            aria-label={t.nav.openMenu}
            aria-expanded={sidebarOpen}
          >
            <Menu className="w-5 h-5" aria-hidden />
          </button>

          {showBack && (
            <button
              type="button"
              onClick={goBack}
              className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gold transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden />
              {t.common.back}
            </button>
          )}

          <h1 className="font-semibold text-gray-800 text-sm flex-1 truncate">
            {NAV.find((n) => n.href === activeHref)?.label ?? t.nav.admin}
          </h1>
          <LanguageSwitcher variant="light" />
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}

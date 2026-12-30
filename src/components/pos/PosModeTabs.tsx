"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingCart, Recycle, Banknote, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { canAccess, homeFor } from "@/lib/access";
import { useLang } from "@/context/LanguageContext";
import { useStoredUser } from "@/hooks/useStoredUser";

export function PosModeTabs() {
  const pathname = usePathname();
  const { t } = useLang();
  const user = useStoredUser();
  // Labels reuse the wording these modes already have elsewhere: the Sell
  // tab of the orders screen, the cashier desk's own title and the buyback
  // page's heading.
  const all = [
    { href: "/pos", label: t.orders.tabSell, icon: ShoppingCart },
    { href: "/pos/cashier", label: t.cashier.title, icon: Banknote },
    { href: "/pos/buyback", label: t.posBuyback.eyebrow, icon: Recycle },
  ];
  // Only what this role may open (the same rules the middleware enforces), so
  // no tab just bounces. Until the user is known only Sell — which every POS
  // role has — is shown, rather than flashing tabs that then disappear.
  const tabs = all.filter(({ href }) => (user ? canAccess(user.role, href) : href === "/pos"));
  // A role whose home is the back office gets a way back to it (the admin sidebar links here, to the cashier desk).
  const home = user ? homeFor(user.role) : null;
  if (home?.startsWith("/admin")) tabs.push({ href: home, label: t.nav.admin, icon: LayoutDashboard });
  return (
    <div className="flex items-center gap-1 bg-white/5 rounded-lg p-1">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active =
          href === "/pos" ? pathname === "/pos" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-1.5 px-4 py-1.5 rounded text-xs uppercase tracking-widest transition-colors",
              active
                ? "bg-gold text-black font-semibold"
                : "text-pos-gray hover:text-pos-cream",
            )}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden />
            {label}
          </Link>
        );
      })}
    </div>
  );
}

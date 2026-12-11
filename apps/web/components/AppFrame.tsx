"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight } from "lucide-react";
import { BrandLogo } from "./BrandLogo.tsx";
import { usePrefs } from "./Prefs.tsx";

export interface NavItem { href: string; label: string; Icon: LucideIcon; also?: string[] }

/**
 * App frame for both perspectives: one world, two characters (V2). Full-screen on phones (no device mock),
 * centred column on larger screens. Role is a display preference; the link to the other perspective is not a permission.
 */
export function AppFrame({ role, nav, children, hideSwitch = false, demoNote = "Erfundene Beispieldaten. Nichts wird gespeichert oder verbunden." }: {
  role: "child" | "parent"; nav: NavItem[]; children: ReactNode;
  /** Text of the demo banner; null hides it (live mode with real family data). */
  demoNote?: string | null;
  /** Hide the parent/child switch (a paired child device has no business in the parent view). */
  hideSwitch?: boolean;
}) {
  const path = usePathname();
  const { theme, look } = usePrefs();
  const current = (href: string) => { const item = nav.find(n => n.href === href); return href === nav[0].href ? path === href || !!item?.also?.some(a => path.startsWith(a)) : path.startsWith(href) || !!item?.also?.some(a => path.startsWith(a)); };
  return (
    <div className={`fo-app fo-app--${role}`} data-fo-role={role} data-fo-theme={theme} data-fo-look={role === "child" ? look : undefined}>
      <a className="fo-skip" href="#inhalt">Zum Inhalt springen</a>
      {demoNote && <aside className="fo-demo" aria-label="Demo-Hinweis"><strong>Demo</strong><span>{demoNote}</span></aside>}
      <header className="fo-appbar">
        <Link href="/" className="fo-logo">
          <BrandLogo /><span className="fo-sr-only">familyOS</span> <span className="fo-logo__mode">{role === "child" ? "Explore" : "Command"}</span><span className="fo-sr-only">, zur Startseite</span>
        </Link>
        <span className="fo-appbar__end">
        {/* Slot for live actions (e.g. the parents' bell, ParentInbox) – filled by a portal, empty in the demo. */}
        <span id="fo-appbar-actions" className="fo-appbar__actions" />
        {!hideSwitch && <Link className="fo-appbar__switch" href={role === "child" ? "/command" : "/explore"}>
          <ArrowLeftRight size={15} aria-hidden="true" />{role === "child" ? "Elternansicht" : "Kinderansicht"}
        </Link>}
        </span>
      </header>
      <main id="inhalt" className="fo-view" tabIndex={-1}>{children}</main>
      <nav className="fo-tabbar" aria-label={role === "child" ? "Explore-Navigation" : "Command-Navigation"}>
        <ul>
          {nav.map(({ href, label, Icon }) => (
            <li key={href}><Link href={href} aria-current={current(href) ? "page" : undefined}><Icon size={20} aria-hidden="true" /><span>{label}</span></Link></li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

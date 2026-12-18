import type { ReactNode } from "react";
import type { NavItem } from "./nav";
import { SiteHeader } from "./site-header";

/**
 * The page frame: skip link, header, main content and footer. Route groups
 * ((public), (app), (admin)) each wrap their pages in it with their own
 * navigation.
 */
export function AppShell({
  nav,
  userMenu,
  area,
  children,
}: {
  nav: NavItem[];
  userMenu?: ReactNode;
  area?: string;
  children: ReactNode;
}) {
  return (
    <>
      <a
        href="#main-content"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-control px-4 py-3 font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to main content
      </a>
      <SiteHeader nav={nav} userMenu={userMenu} area={area} />
      <main
        id="main-content"
        tabIndex={-1}
        data-skip-focus
        className="mx-auto w-full max-w-5xl px-4 py-8"
      >
        {children}
      </main>
      <footer className="border-border text-muted-foreground mx-auto max-w-5xl border-t px-4 py-6 text-sm">
        RSVP
      </footer>
    </>
  );
}

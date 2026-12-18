"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav";

/**
 * The header every page shares: brand, navigation and an optional user menu.
 * From 640 px up the links sit in the bar; below that they fold into a
 * "Menu" button, so nothing overflows at 320 px.
 */
export function SiteHeader({
  nav,
  userMenu,
  area,
}: {
  nav: NavItem[];
  userMenu?: ReactNode;
  /** Shown beside the brand, e.g. "Admin", so people know where they are. */
  area?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();

  const links = nav.map((item) => {
    const current =
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={current ? "page" : undefined}
        onClick={() => setOpen(false)}
        className={cn(
          "flex min-h-11 items-center rounded-control px-3 py-2 text-base font-medium hover:bg-muted",
          current && "bg-secondary text-secondary-foreground",
        )}
      >
        {item.label}
      </Link>
    );
  });

  return (
    <header className="border-border bg-background border-b">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2">
        <Link
          href="/"
          className="text-primary flex min-h-11 items-center text-xl font-bold"
        >
          RSVP
          {area ? (
            <span className="text-muted-foreground ml-2 text-sm font-medium">
              {area}
            </span>
          ) : null}
        </Link>
        <nav aria-label="Main" className="ml-4 hidden gap-1 sm:flex">
          {links}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          {userMenu}
          {nav.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={menuId}
              onClick={() => setOpen((value) => !value)}
              className="hover:bg-muted flex min-h-11 items-center gap-2 rounded-control px-3 py-2 sm:hidden"
            >
              {open ? (
                <X aria-hidden className="size-5" />
              ) : (
                <Menu aria-hidden className="size-5" />
              )}
              Menu
            </button>
          ) : null}
        </div>
      </div>
      {nav.length > 0 ? (
        <nav
          id={menuId}
          aria-label="Main"
          hidden={!open}
          className="border-border flex flex-col gap-1 border-t px-4 py-2 sm:hidden"
        >
          {links}
        </nav>
      ) : null}
    </header>
  );
}

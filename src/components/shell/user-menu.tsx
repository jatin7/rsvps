"use client";
import { ChevronDown, LogOut, User } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { cn } from "@/lib/utils";
import type { ShellUser } from "./nav";

/**
 * The signed-in user's menu: name, links and sign out. Sign-in (ticket 10)
 * supplies the user and the sign-out action; until then no layout passes one.
 */
export function UserMenu({
  user,
  links = [],
  signOutAction,
}: {
  user: ShellUser;
  links?: { href: string; label: string }[];
  /** A server action or URL-backed form handler that ends the session. */
  signOutAction?: (formData: FormData) => void | Promise<void>;
}) {
  const item =
    "data-[highlighted]:bg-muted flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-base outline-none";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="hover:bg-muted flex min-h-11 items-center gap-2 rounded-control px-3 py-2"
        aria-label={`Account menu for ${user.name}`}
      >
        <User aria-hidden className="size-5" />
        <span className="hidden max-w-40 truncate sm:inline">{user.name}</span>
        <ChevronDown aria-hidden className="size-4" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="border-border bg-background text-foreground z-50 min-w-56 rounded-control border p-1 shadow-lg"
        >
          <DropdownMenu.Label className="px-3 py-2 text-sm">
            <span className="block font-semibold">{user.name}</span>
            <span className="text-muted-foreground block break-all">
              {user.email}
            </span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="bg-border my-1 h-px" />
          {links.map((link) => (
            <DropdownMenu.Item key={link.href} asChild>
              <a href={link.href} className={item}>
                {link.label}
              </a>
            </DropdownMenu.Item>
          ))}
          {signOutAction ? (
            <form action={signOutAction}>
              <DropdownMenu.Item asChild>
                <button type="submit" className={cn(item, "text-left")}>
                  <LogOut aria-hidden className="size-5" />
                  Sign out
                </button>
              </DropdownMenu.Item>
            </form>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

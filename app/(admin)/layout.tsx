import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { Loading, Skeleton } from "@/components/ui/skeleton";
import { SESSION_COOKIE, userForSession } from "@/server/auth/session";
import { db } from "@/server/db/client";

// Admin pages. Only ADMIN gets past this layout: it re-reads the session and
// the user's roles on every request. Anonymous visitors go to sign-in; anyone
// else gets a plain 404, so the area's existence isn't confirmed. Hiding links
// is cosmetic: the API enforces roles on its own (docs/rbac.md).
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <Loading label="Loading" className="mx-auto max-w-5xl p-4">
          <Skeleton className="h-10 w-1/3" />
        </Loading>
      }
    >
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? await userForSession(db(), token, new Date()) : null;
  if (!user) redirect("/login");
  if (!user.roles.includes("ADMIN") || user.emailVerifiedAt === null) {
    notFound();
  }

  return (
    <AppShell
      area="Admin"
      nav={[
        { href: "/", label: "Home" },
        { href: "/admin", label: "Overview" },
      ]}
    >
      {children}
    </AppShell>
  );
}

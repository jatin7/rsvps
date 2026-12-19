import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { Loading, Skeleton } from "@/components/ui/skeleton";
import { SESSION_COOKIE, userForSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { AccountMenu } from "./account-menu";

// Signed-in pages. Nobody gets past this layout without a live session: it
// re-checks the session, and the user's status, on every request.
export default function SignedInLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <Loading label="Loading" className="mx-auto max-w-5xl p-4">
          <Skeleton className="h-10 w-1/3" />
        </Loading>
      }
    >
      <SignedInShell>{children}</SignedInShell>
    </Suspense>
  );
}

async function SignedInShell({ children }: { children: ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? await userForSession(db(), token, new Date()) : null;
  if (!user) redirect("/login");

  return (
    <AppShell
      nav={[
        { href: "/", label: "Home" },
        { href: "/events", label: "My events" },
        { href: "/dashboard", label: "Dashboard" },
      ]}
      userMenu={<AccountMenu name={user.name} email={user.email} />}
    >
      {user.emailVerifiedAt === null ? (
        <div
          role="status"
          className="border-border bg-muted mb-6 rounded-control border p-4"
        >
          <p className="font-semibold">Confirm your email address</p>
          <p>
            Some features stay locked until you do.{" "}
            <Link href="/signup/check-email" className="underline">
              Get a new link
            </Link>
          </p>
        </div>
      ) : null}
      {children}
    </AppShell>
  );
}

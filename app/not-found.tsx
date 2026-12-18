import { SearchX } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <AppShell nav={[{ href: "/", label: "Home" }]}>
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        icon={SearchX}
        title="We can't find that page"
        description="The link may be old or mistyped."
        action={
          <Button asChild>
            <Link href="/">Go to the home page</Link>
          </Button>
        }
      />
    </AppShell>
  );
}

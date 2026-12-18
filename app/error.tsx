"use client";
import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

// Shown when a page fails while rendering. Shows no error details: the
// server has logged them, and `digest` ties this page to that log line.
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Page error", error.digest);
  }, [error]);

  return (
    <main id="main-content" className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="sr-only">Something went wrong</h1>
      <EmptyState
        icon={TriangleAlert}
        title="Something went wrong"
        description={
          error.digest
            ? `Please try again. If it keeps happening, quote reference ${error.digest}.`
            : "Please try again."
        }
        action={<Button onClick={reset}>Try again</Button>}
      />
    </main>
  );
}

"use client";
import { CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/forms";

type State =
  { kind: "working" } | { kind: "done" } | { kind: "failed"; message: string };

export function VerifyResult() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<State>(
    token
      ? { kind: "working" }
      : {
          kind: "failed",
          message:
            "This link is missing its token. Open the link in your email again.",
        },
  );
  // React runs effects twice in development; a token works once.
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    // Take the token out of the address bar and the history.
    window.history.replaceState(null, "", window.location.pathname);
    void sendJson("/api/v1/auth/verify-email", { token }).then((result) => {
      setState(
        result.ok
          ? { kind: "done" }
          : { kind: "failed", message: result.error.message },
      );
    });
  }, [token]);

  if (state.kind === "working") {
    return (
      <div role="status" className="max-w-md">
        <h1 className="text-3xl font-bold">Confirming your email…</h1>
      </div>
    );
  }

  if (state.kind === "done") {
    return (
      <div className="flex max-w-md flex-col gap-4">
        <CircleCheck aria-hidden className="text-success size-10" />
        <h1 className="text-3xl font-bold">Email confirmed</h1>
        <p className="text-lg">Your account is ready to use.</p>
        <Button asChild className="self-start">
          <Link href="/dashboard">Go to your dashboard</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex max-w-md flex-col gap-4">
      <CircleAlert aria-hidden className="text-destructive size-10" />
      <h1 className="text-3xl font-bold">
        We couldn&apos;t confirm your email
      </h1>
      <p role="alert" className="text-lg">
        {state.message}
      </p>
      <Button asChild className="self-start">
        <Link href="/signup/check-email">Get a new link</Link>
      </Button>
    </div>
  );
}

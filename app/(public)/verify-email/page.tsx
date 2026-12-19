import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, Skeleton } from "@/components/ui/skeleton";
import { VerifyResult } from "./verify-result";

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false },
  // The link carries a one-time token: don't leak it in the Referer header.
  referrer: "no-referrer",
};

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <Loading label="Confirming your email" className="max-w-md">
          <Skeleton className="h-10 w-2/3" />
        </Loading>
      }
    >
      <VerifyResult />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, Skeleton } from "@/components/ui/skeleton";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
  // The link carries a one-time token: don't leak it in the Referer header.
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <Loading label="Loading" className="flex max-w-md flex-col gap-4">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-12 w-full" />
        </Loading>
      }
    >
      <ResetForm />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, Loading } from "@/components/ui/skeleton";
import { LockKeyhole } from "lucide-react";
import { env } from "@/server/env";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <Loading label="Loading" className="flex max-w-md flex-col gap-4">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Loading>
      }
    >
      <SignupContent />
    </Suspense>
  );
}

// The mode is read per request, so changing SIGNUP_MODE needs no rebuild.
async function SignupContent() {
  await connection();
  if (env().SIGNUP_MODE === "invite_only") {
    return (
      <>
        <h1 className="sr-only">Create an account</h1>
        <EmptyState
          icon={LockKeyhole}
          title="Sign-up is by invitation only"
          description="Ask the organiser for an invitation. The link in the invitation email lets you create your account."
        />
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Create an account</h1>
      <SignupForm />
    </>
  );
}

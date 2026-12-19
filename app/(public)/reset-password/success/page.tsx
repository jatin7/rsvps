import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Password changed" };

export default function ResetSuccessPage() {
  return (
    <div className="flex max-w-md flex-col gap-4">
      <CircleCheck aria-hidden className="text-success size-10" />
      <h1 className="text-3xl font-bold">Password changed</h1>
      <p className="text-lg">
        You have been signed out everywhere. Sign in with your new password.
      </p>
      <Button asChild className="self-start">
        <Link href="/login">Sign in</Link>
      </Button>
    </div>
  );
}

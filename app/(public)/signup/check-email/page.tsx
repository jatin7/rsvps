import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { ResendForm } from "./resend-form";

export const metadata: Metadata = {
  title: "Check your email",
  robots: { index: false },
};

export default function CheckEmailPage() {
  return (
    <div className="flex max-w-md flex-col gap-6">
      <div className="flex flex-col gap-3">
        <MailCheck aria-hidden className="text-primary size-10" />
        <h1 className="text-3xl font-bold">Check your email</h1>
        <p className="text-lg">
          If the address can be used for an account, we have sent a link to
          confirm it. The link works for 24 hours.
        </p>
        <p className="text-muted-foreground">
          Nothing arrived? Look in your spam folder, or ask for a new link
          below. A new link replaces the old one.
        </p>
      </div>
      <ResendForm />
    </div>
  );
}

import type { Metadata } from "next";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = {
  title: "Forgot your password?",
  robots: { index: false },
};

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-bold">Forgot your password?</h1>
      <p className="text-muted-foreground mb-6 max-w-md">
        Enter your email address and we will send you a link to choose a new
        one.
      </p>
      <ForgotForm />
    </>
  );
}

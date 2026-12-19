"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { TextField } from "@/components/ui/text-field";
import {
  passwordResetRequestSchema,
  type PasswordResetRequestInput,
} from "@/lib/auth-schemas";
import { applyServerErrors, sendJson } from "@/lib/forms";

export function ForgotForm() {
  const [formError, setFormError] = useState<string>();
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordResetRequestInput>({
    resolver: zodResolver(passwordResetRequestSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: PasswordResetRequestInput) {
    setFormError(undefined);
    const result = await sendJson(
      "/api/v1/auth/password-reset/request",
      values,
    );
    if (!result.ok) {
      setFormError(applyServerErrors(result.error, setError, ["email"]));
      return;
    }
    // The same message whether or not the address has an account.
    setSent(true);
  }

  if (sent) {
    return (
      <div role="status" className="flex max-w-md flex-col gap-3">
        <MailCheck aria-hidden className="text-primary size-10" />
        <h2 className="text-2xl font-bold">Check your email</h2>
        <p>
          If that address has an account, we have sent a link to choose a new
          password. It works once and for 30 minutes.
        </p>
        <Link href="/login" className="text-primary underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Reset your password"
      className="flex max-w-md flex-col gap-5"
    >
      <FormError message={formError} />
      <TextField
        label="Email"
        type="email"
        required
        autoComplete="email"
        error={errors.email?.message}
        {...register("email")}
      />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Sending…" : "Send reset link"}
      </Button>
      <Link href="/login" className="text-primary underline">
        Back to sign in
      </Link>
    </form>
  );
}

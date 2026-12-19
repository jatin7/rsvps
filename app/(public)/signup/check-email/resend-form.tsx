"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { resendVerificationSchema, type ResendInput } from "@/lib/auth-schemas";
import { applyServerErrors, sendJson } from "@/lib/forms";

export function ResendForm() {
  const toast = useToast();
  const [formError, setFormError] = useState<string>();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResendInput>({
    resolver: zodResolver(resendVerificationSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ResendInput) {
    setFormError(undefined);
    const result = await sendJson("/api/v1/auth/resend-verification", values);
    if (!result.ok) {
      setFormError(applyServerErrors(result.error, setError, ["email"]));
      return;
    }
    // Same message whether or not the address has an account.
    toast({
      title: "Link requested",
      description:
        "If that address needs confirming, a new link is on its way.",
      variant: "success",
    });
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Send a new link"
      className="flex flex-col gap-4"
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
      <Button type="submit" variant="outline" disabled={isSubmitting}>
        Send a new link
      </Button>
    </form>
  );
}

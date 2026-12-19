"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { TextField } from "@/components/ui/text-field";
import {
  PASSWORD_MIN_LENGTH,
  resetPasswordFormSchema,
  type ResetPasswordFormInput,
} from "@/lib/auth-schemas";
import { applyServerErrors, sendJson } from "@/lib/forms";

const INVALID_LINK = "This link is invalid or has expired. Request a new one.";

export function ResetForm() {
  const router = useRouter();
  // Keep the token in state, then take it out of the address bar and history.
  const fromUrl = useSearchParams().get("token");
  const [token] = useState(fromUrl);
  const [formError, setFormError] = useState<string>();
  const [linkProblem, setLinkProblem] = useState(
    token ? undefined : INVALID_LINK,
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormInput>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });

  useEffect(() => {
    if (token) window.history.replaceState(null, "", window.location.pathname);
  }, [token]);

  async function onSubmit(values: ResetPasswordFormInput) {
    setFormError(undefined);
    const result = await sendJson("/api/v1/auth/password-reset/confirm", {
      token,
      newPassword: values.newPassword,
    });
    if (!result.ok) {
      if (result.error.code === "invalid_token") {
        setLinkProblem(result.error.message);
        return;
      }
      setFormError(applyServerErrors(result.error, setError, ["newPassword"]));
      return;
    }
    router.push("/reset-password/success");
  }

  if (linkProblem) {
    return (
      <div className="flex max-w-md flex-col gap-4">
        <CircleAlert aria-hidden className="text-destructive size-10" />
        <h1 className="text-3xl font-bold">
          We couldn&apos;t reset your password
        </h1>
        <p role="alert" className="text-lg">
          {linkProblem}
        </p>
        <Button asChild className="self-start">
          <Link href="/forgot-password">Get a new link</Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Choose a new password</h1>
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        aria-label="Choose a new password"
        className="flex max-w-md flex-col gap-5"
      >
        <FormError message={formError} />
        <TextField
          label="New password"
          type="password"
          required
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. A few words in a row works well.`}
          error={errors.newPassword?.message}
          {...register("newPassword")}
        />
        <TextField
          label="New password again"
          type="password"
          required
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Change password"}
        </Button>
      </form>
    </>
  );
}

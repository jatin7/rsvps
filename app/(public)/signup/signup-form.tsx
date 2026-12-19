"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { TextField } from "@/components/ui/text-field";
import {
  PASSWORD_MIN_LENGTH,
  signupSchema,
  type SignupInput,
} from "@/lib/auth-schemas";
import { applyServerErrors, sendJson } from "@/lib/forms";

const FIELDS = ["name", "email", "password"] as const;

export function SignupForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string>();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(values: SignupInput) {
    setFormError(undefined);
    const result = await sendJson("/api/v1/auth/signup", values);
    if (!result.ok) {
      setFormError(applyServerErrors(result.error, setError, FIELDS));
      return;
    }
    // The address is not put in the URL: it is personal data.
    router.push("/signup/check-email");
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Create an account"
      className="flex max-w-md flex-col gap-5"
    >
      <FormError message={formError} />
      <TextField
        label="Your name"
        required
        autoComplete="name"
        error={errors.name?.message}
        {...register("name")}
      />
      <TextField
        label="Email"
        type="email"
        required
        autoComplete="email"
        error={errors.email?.message}
        {...register("email")}
      />
      <TextField
        label="Password"
        type="password"
        required
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A few words in a row works well.`}
        error={errors.password?.message}
        {...register("password")}
      />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}

"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { TextField } from "@/components/ui/text-field";
import { loginSchema, type LoginInput } from "@/lib/auth-schemas";
import { sendJson, setCsrfToken } from "@/lib/forms";

export function LoginForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginInput) {
    setFormError(undefined);
    const result = await sendJson<{ csrfToken: string }>(
      "/api/v1/auth/login",
      values,
    );
    if (!result.ok) {
      // One message for every failure: wrong password, unknown email or a
      // disabled account. The server says the same for all of them.
      setFormError(
        result.error.status === 401
          ? "Invalid email or password."
          : result.error.message,
      );
      return;
    }
    setCsrfToken(result.data.csrfToken);
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Sign in"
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
      <TextField
        label="Password"
        type="password"
        required
        autoComplete="current-password"
        error={errors.password?.message}
        {...register("password")}
      />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
      <Link href="/forgot-password" className="text-primary underline">
        Forgot your password?
      </Link>
    </form>
  );
}

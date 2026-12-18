"use client";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { controlClass, Field } from "./field";

interface Shared {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  fieldClassName?: string;
}

export function TextField({
  label,
  error,
  hint,
  required,
  fieldClassName,
  className,
  ...props
}: Shared & Omit<ComponentProps<"input">, "id" | "required">) {
  return (
    <Field
      label={label}
      error={error}
      hint={hint}
      required={required}
      className={fieldClassName}
    >
      {(control) => (
        <input
          {...control}
          required={required}
          className={cn(controlClass, className)}
          {...props}
        />
      )}
    </Field>
  );
}

export function TextArea({
  label,
  error,
  hint,
  required,
  fieldClassName,
  className,
  ...props
}: Shared & Omit<ComponentProps<"textarea">, "id" | "required">) {
  return (
    <Field
      label={label}
      error={error}
      hint={hint}
      required={required}
      className={fieldClassName}
    >
      {(control) => (
        <textarea
          {...control}
          required={required}
          rows={4}
          className={cn(controlClass, className)}
          {...props}
        />
      )}
    </Field>
  );
}

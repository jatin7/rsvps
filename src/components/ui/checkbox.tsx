"use client";
import { Check } from "lucide-react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { FieldError } from "./field";

interface CheckboxFieldProps {
  label: string;
  description?: string;
  error?: string;
  name?: string;
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean | "indeterminate") => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

/** One checkbox with its label, optional description and error. */
export function CheckboxField({
  label,
  description,
  error,
  required,
  className,
  ...root
}: CheckboxFieldProps) {
  const id = useId();
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [descriptionId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-start gap-3">
        <CheckboxPrimitive.Root
          id={id}
          required={required}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className="border-input bg-background data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:border-primary aria-[invalid=true]:border-destructive mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-sm border-2 disabled:opacity-60"
          {...root}
        >
          <CheckboxPrimitive.Indicator>
            <Check aria-hidden className="size-4" strokeWidth={3} />
          </CheckboxPrimitive.Indicator>
        </CheckboxPrimitive.Root>
        <div className="flex flex-col">
          <label htmlFor={id} className="text-base font-medium">
            {label}
            {required ? (
              <span className="text-muted-foreground font-normal">
                {" "}
                (required)
              </span>
            ) : null}
          </label>
          {description ? (
            <p id={descriptionId} className="text-muted-foreground text-sm">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

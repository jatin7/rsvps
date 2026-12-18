"use client";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { FieldError } from "./field";

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
}

interface RadioGroupFieldProps {
  legend: string;
  options: RadioOption[];
  error?: string;
  hint?: string;
  required?: boolean;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
}

/** A group of radio buttons, named by a visible legend. */
export function RadioGroupField({
  legend,
  options,
  error,
  hint,
  required,
  className,
  ...root
}: RadioGroupFieldProps) {
  const id = useId();
  const legendId = `${id}-legend`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <p id={legendId} className="text-sm font-medium">
        {legend}
        {required ? (
          <span className="text-muted-foreground font-normal"> (required)</span>
        ) : null}
      </p>
      {hint ? (
        <p id={hintId} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
      <RadioGroupPrimitive.Root
        aria-labelledby={legendId}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        required={required}
        className="flex flex-col gap-2"
        {...root}
      >
        {options.map((option) => {
          const optionId = `${id}-${option.value}`;
          return (
            <div key={option.value} className="flex items-start gap-3">
              <RadioGroupPrimitive.Item
                id={optionId}
                value={option.value}
                className="border-input bg-background data-[state=checked]:border-primary mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2"
              >
                <RadioGroupPrimitive.Indicator className="bg-primary size-3 rounded-full" />
              </RadioGroupPrimitive.Item>
              <div className="flex flex-col">
                <label htmlFor={optionId} className="text-base">
                  {option.label}
                </label>
                {option.description ? (
                  <p className="text-muted-foreground text-sm">
                    {option.description}
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </RadioGroupPrimitive.Root>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

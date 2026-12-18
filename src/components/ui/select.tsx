"use client";
import { Check, ChevronDown } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { controlClass, Field } from "./field";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  placeholder?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

/** A labelled dropdown (Radix Select): keyboard and screen-reader ready. */
export function SelectField({
  label,
  options,
  placeholder = "Choose an option",
  error,
  hint,
  required,
  className,
  ...root
}: SelectFieldProps) {
  return (
    <Field
      label={label}
      error={error}
      hint={hint}
      required={required}
      className={className}
    >
      {(control) => (
        <SelectPrimitive.Root required={required} {...root}>
          <SelectPrimitive.Trigger
            {...control}
            className={cn(
              controlClass,
              "flex items-center justify-between gap-2 text-left data-[placeholder]:text-muted-foreground",
            )}
          >
            <SelectPrimitive.Value placeholder={placeholder} />
            <SelectPrimitive.Icon>
              <ChevronDown aria-hidden className="size-5" />
            </SelectPrimitive.Icon>
          </SelectPrimitive.Trigger>
          <SelectPrimitive.Portal>
            <SelectPrimitive.Content
              position="popper"
              sideOffset={4}
              className="border-border bg-background text-foreground z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-control border shadow-lg"
            >
              <SelectPrimitive.Viewport className="p-1">
                {options.map((option) => (
                  <SelectPrimitive.Item
                    key={option.value}
                    value={option.value}
                    className="data-[highlighted]:bg-muted relative flex min-h-11 cursor-pointer items-center rounded-sm py-2 pr-3 pl-9 text-base outline-none select-none"
                  >
                    <span className="absolute left-2 inline-flex size-5 items-center justify-center">
                      <SelectPrimitive.ItemIndicator>
                        <Check aria-hidden className="size-4" />
                      </SelectPrimitive.ItemIndicator>
                    </span>
                    <SelectPrimitive.ItemText>
                      {option.label}
                    </SelectPrimitive.ItemText>
                  </SelectPrimitive.Item>
                ))}
              </SelectPrimitive.Viewport>
            </SelectPrimitive.Content>
          </SelectPrimitive.Portal>
        </SelectPrimitive.Root>
      )}
    </Field>
  );
}

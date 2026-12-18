"use client";
import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

interface DialogContentProps extends Omit<
  ComponentProps<typeof DialogPrimitive.Content>,
  "title"
> {
  /** Names the dialog for screen readers. Required. */
  title: string;
  description?: string;
  /** Hide the title visually and keep it for screen readers. */
  hideTitle?: boolean;
  footer?: ReactNode;
}

/**
 * A modal dialog (Radix): focus moves in, stays inside and returns to the
 * trigger when it closes; Escape closes it.
 */
export function DialogContent({
  title,
  description,
  hideTitle,
  footer,
  className,
  children,
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/50" />
      <DialogPrimitive.Content
        className={cn(
          "bg-background text-foreground fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-control p-6 shadow-xl",
          className,
        )}
        {...props}
      >
        <DialogPrimitive.Title
          className={cn("text-xl font-semibold", hideTitle && "sr-only")}
        >
          {title}
        </DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="text-muted-foreground text-base">
            {description}
          </DialogPrimitive.Description>
        ) : (
          // Radix warns when a dialog has no description; say so explicitly.
          <DialogPrimitive.Description className="sr-only">
            {title}
          </DialogPrimitive.Description>
        )}
        {children}
        {footer ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : null}
        <DialogPrimitive.Close
          aria-label="Close"
          className="hover:bg-muted absolute top-3 right-3 inline-flex size-11 items-center justify-center rounded-control"
        >
          <X aria-hidden className="size-5" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

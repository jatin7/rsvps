"use client";
import { X } from "lucide-react";
import { Toast as ToastPrimitive } from "radix-ui";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

export interface ToastOptions {
  title: string;
  description?: string;
  /** "error" is announced at once; others wait for a pause (aria-live). */
  variant?: "default" | "success" | "error";
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<((toast: ToastOptions) => void) | null>(
  null,
);

/** `const toast = useToast(); toast({ title: "Saved" });` */
export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast needs a <ToastProvider> above it.");
  return toast;
}

let nextId = 0;

/**
 * Shows toasts in a labelled live region (Radix Toast), so screen readers
 * announce them. They stay long enough to read, pause while hovered or
 * focused, and can be dismissed with the keyboard (F8 jumps to them).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const show = useCallback((options: ToastOptions) => {
    setToasts((current) => [...current, { id: (nextId += 1), ...options }]);
  }, []);
  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider duration={8000} label="Notifications">
        {children}
        {toasts.map(({ id, title, description, variant = "default" }) => (
          <ToastPrimitive.Root
            key={id}
            type={variant === "error" ? "foreground" : "background"}
            onOpenChange={(open) => {
              if (!open) setToasts((all) => all.filter((t) => t.id !== id));
            }}
            className={cn(
              "bg-background text-foreground flex items-start gap-3 rounded-control border-2 p-4 shadow-lg",
              variant === "error" ? "border-destructive" : "border-border",
              variant === "success" && "border-success",
            )}
          >
            <div className="flex-1">
              <ToastPrimitive.Title className="font-semibold">
                {title}
              </ToastPrimitive.Title>
              {description ? (
                <ToastPrimitive.Description className="text-muted-foreground text-sm">
                  {description}
                </ToastPrimitive.Description>
              ) : null}
            </div>
            <ToastPrimitive.Close
              aria-label="Dismiss notification"
              className="hover:bg-muted -m-2 inline-flex size-11 items-center justify-center rounded-control"
            >
              <X aria-hidden className="size-5" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed right-0 bottom-0 z-[60] flex w-full max-w-sm flex-col gap-2 p-4 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

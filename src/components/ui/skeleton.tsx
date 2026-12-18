import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A grey placeholder while content loads. Decorative: hidden from screen readers. */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      className={cn(
        "bg-muted rounded-control motion-safe:animate-pulse",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Wrap skeletons in this, so screen readers hear one "Loading" instead of
 * silence, and the region is marked busy.
 */
export function Loading({
  label = "Loading",
  children,
  className,
}: {
  label?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

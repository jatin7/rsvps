import { cn } from "@/lib/utils";

const LABELS = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  CANCELLED: "Cancelled",
  COMPLETED: "Over",
} as const;

export type EventStatusName = keyof typeof LABELS;

/**
 * The status as a word, never colour alone. Colours are the design tokens'
 * muted and primary pairs so contrast holds in every theme.
 */
export function StatusBadge({
  status,
  className,
}: {
  status: EventStatusName;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-medium",
        status === "PUBLISHED"
          ? "border-transparent bg-primary text-primary-foreground"
          : status === "CANCELLED"
            ? "border-destructive text-destructive line-through"
            : "border-border bg-muted text-foreground",
        className,
      )}
    >
      {LABELS[status]}
    </span>
  );
}

export const statusLabel = (status: EventStatusName) => LABELS[status];

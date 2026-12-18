import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** What to show when a list or page has nothing yet: say why, offer a next step. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  headingLevel: Heading = "h2",
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  headingLevel?: "h2" | "h3";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-border flex flex-col items-center gap-3 rounded-control border border-dashed p-8 text-center",
        className,
      )}
    >
      {Icon ? (
        <Icon aria-hidden className="text-muted-foreground size-10" />
      ) : null}
      <Heading className="text-lg font-semibold">{title}</Heading>
      {description ? (
        <p className="text-muted-foreground max-w-prose">{description}</p>
      ) : null}
      {action}
    </div>
  );
}

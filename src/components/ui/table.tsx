import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A data table. The wrapper scrolls sideways on a narrow screen, so it is
 * focusable and named: a keyboard user can scroll it (axe:
 * scrollable-region-focusable).
 */
export function Table({
  label,
  className,
  children,
  ...props
}: ComponentProps<"table"> & { label: string }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="border-border overflow-x-auto rounded-control border"
    >
      <table
        className={cn("w-full border-collapse text-left text-base", className)}
        {...props}
      >
        <caption className="sr-only">{label}</caption>
        {children}
      </table>
    </div>
  );
}

export const TableHeader = (props: ComponentProps<"thead">) => (
  <thead className="bg-muted" {...props} />
);
export const TableBody = (props: ComponentProps<"tbody">) => (
  <tbody className="divide-border divide-y" {...props} />
);
export const TableRow = (props: ComponentProps<"tr">) => <tr {...props} />;

export const TableHead = ({ className, ...props }: ComponentProps<"th">) => (
  <th
    scope="col"
    className={cn(
      "px-4 py-3 text-sm font-semibold whitespace-nowrap",
      className,
    )}
    {...props}
  />
);

export const TableCell = ({ className, ...props }: ComponentProps<"td">) => (
  <td className={cn("px-4 py-3", className)} {...props} />
);

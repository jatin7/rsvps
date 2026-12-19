import { cn } from "@/lib/utils";

/**
 * The one place a description is shown, on the host's screens and on the
 * public invite page alike, so it reads the same in both (ticket 17).
 *
 * `html` must be what the server stored: it was sanitized on save with an
 * allowlist (p, br, h2, h3, strong, em, ul, ol, li and links) and is the only
 * HTML ever rendered. The host's live preview passes the editor's own output,
 * which the editor builds from the same short list of elements.
 */
export function EventDescription({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 [overflow-wrap:anywhere]",
        "[&_h2]:text-xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold",
        "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6",
        "[&_a]:text-primary [&_a]:underline [&_li>p]:m-0",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

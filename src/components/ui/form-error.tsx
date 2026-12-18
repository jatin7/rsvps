import { AlertCircle } from "lucide-react";

/**
 * A message that applies to the whole form (not one field), e.g. "We couldn't
 * reach the server". Announced when it appears.
 */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="border-destructive text-destructive flex items-start gap-2 rounded-control border-2 p-3 text-sm font-medium"
    >
      <AlertCircle aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p>{message}</p>
    </div>
  );
}

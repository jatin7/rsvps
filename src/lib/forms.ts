// The standard form pattern (docs/ui.md): react-hook-form validates with the
// shared Zod schema, posts JSON to the API, and shows the server's
// validation errors on the right fields.
import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import type { ErrorEnvelope } from "@/lib/api/error-envelope";

export type ApiFailure = ErrorEnvelope["error"] & { status: number };

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; error: ApiFailure };

/**
 * POSTs (or PUTs, PATCHes, DELETEs) JSON to our own API. CSRF-safe by
 * construction: the body is JSON, which a cross-site form can't send; the
 * cookie is SameSite=Lax; and the server checks the Origin header
 * (src/server/http/csrf.ts).
 */
export async function sendJson<T>(
  url: string,
  body: unknown,
  method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      error: {
        status: 0,
        code: "service_unavailable",
        message:
          "We couldn't reach the server. Check your connection and try again.",
      },
    };
  }

  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, data: payload as T };

  const error = (payload as Partial<ErrorEnvelope> | null)?.error;
  return {
    ok: false,
    error: {
      status: response.status,
      code: error?.code ?? "internal_error",
      message: error?.message ?? "Something went wrong. Please try again.",
      fields: error?.fields,
    },
  };
}

/**
 * Puts the server's per-field messages on the form's fields. Messages for a
 * field are joined; anything that isn't a known field (or is form-wide, key
 * `_`) lands on `root.server`, so a form-level error is never lost.
 * Returns the message to show at the top of the form, if any.
 */
export function applyServerErrors<T extends FieldValues>(
  failure: ApiFailure,
  setError: UseFormSetError<T>,
  fieldNames: readonly string[],
): string | undefined {
  const leftovers: string[] = [];
  for (const [name, messages] of Object.entries(failure.fields ?? {})) {
    if (fieldNames.includes(name)) {
      setError(name as FieldPath<T>, {
        type: "server",
        message: messages.join(" "),
      });
    } else {
      leftovers.push(...messages);
    }
  }
  const hasFieldErrors = Object.keys(failure.fields ?? {}).length > 0;
  // A validation failure that the fields explain needs no extra banner.
  if (failure.code === "validation" && hasFieldErrors && leftovers.length === 0)
    return undefined;
  return leftovers.length > 0 ? leftovers.join(" ") : failure.message;
}

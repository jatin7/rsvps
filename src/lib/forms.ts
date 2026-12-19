// The standard form pattern (docs/ui.md): react-hook-form validates with the
// shared Zod schema, posts JSON to the API, and shows the server's
// validation errors on the right fields.
import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import type { ErrorEnvelope } from "@/lib/api/error-envelope";

export type ApiFailure = ErrorEnvelope["error"] & { status: number };

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; error: ApiFailure };

let cachedCsrfToken: string | undefined;

/** Remembers the session's CSRF token (sign-in returns it). */
export function setCsrfToken(token: string | undefined): void {
  cachedCsrfToken = token;
}

/** The token for this session: remembered, or asked of the server once. */
async function csrfToken(): Promise<string | undefined> {
  if (cachedCsrfToken) return cachedCsrfToken;
  try {
    const response = await fetch("/api/v1/auth/csrf", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return undefined;
    const body = (await response.json()) as { csrfToken?: string };
    cachedCsrfToken = body.csrfToken;
  } catch {
    // Fall through: the request goes without it and the server answers.
  }
  return cachedCsrfToken;
}

/**
 * POSTs (or PUTs, PATCHes, DELETEs) JSON to our own API. CSRF-safe by
 * construction: the body is JSON, which a cross-site form can't send; the
 * cookie is SameSite=Lax; and the server checks the Origin header
 * (src/server/http/csrf.ts). Requests from a signed-in user that change
 * data also need the session's CSRF token: pass `{ csrf: true }` and it is
 * sent as the `x-csrf-token` header.
 */
export async function sendJson<T>(
  url: string,
  body: unknown,
  method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
  { csrf = false }: { csrf?: boolean } = {},
): Promise<ApiResult<T>> {
  const token = csrf ? await csrfToken() : undefined;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { "x-csrf-token": token } : {}),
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
 * Uploads a file (multipart/form-data) to our own API, with the session's
 * CSRF token. Like sendJson, never throws: a network failure is a result.
 */
export async function sendFile<T>(
  url: string,
  field: string,
  file: File,
  method: "POST" | "PUT" = "PUT",
): Promise<ApiResult<T>> {
  const token = await csrfToken();
  const body = new FormData();
  body.set(field, file);
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      // No Content-Type: the browser adds it, with the multipart boundary.
      headers: {
        Accept: "application/json",
        ...(token ? { "x-csrf-token": token } : {}),
      },
      body,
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

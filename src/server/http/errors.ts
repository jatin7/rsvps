import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import type { ErrorCode, ErrorEnvelope } from "@/lib/api/error-envelope";
import { env } from "@/server/env";
import { assertSameOrigin } from "./csrf";

/** An error that is safe to show to the caller, with its HTTP status. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields?: Record<string, string[]>;
  /** Extra response headers, e.g. Retry-After on a 429. */
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    fields?: Record<string, string[]>,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.headers = headers;
  }
}

export const notFound = (message = "Not found.") =>
  new ApiError(404, "not_found", message);

export function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
  fields?: Record<string, string[]>,
  headers?: Record<string, string>,
): Response {
  const body: ErrorEnvelope = {
    error: { code, message, ...(fields ? { fields } : {}) },
  };
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

/** Groups Zod issues by field path, e.g. `{ "guests.0.name": ["Required"] }`. */
export function fieldErrors(error: ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

/**
 * Turns any thrown value into an error response. Only ApiError and
 * validation messages reach the caller. Anything else is logged on the
 * server and answered with a generic 500, with no stack trace or internal
 * detail, in every environment.
 */
export function toErrorResponse(error: unknown, route = "API route"): Response {
  if (error instanceof ApiError) {
    return errorResponse(
      error.status,
      error.code,
      error.message,
      error.fields,
      error.headers,
    );
  }
  if (error instanceof ZodError) {
    return errorResponse(
      422,
      "validation",
      "Some fields are invalid.",
      fieldErrors(error),
    );
  }
  console.error(`Unhandled error in ${route}:`, error);
  return errorResponse(
    500,
    "internal_error",
    "Something went wrong. Please try again.",
  );
}

/**
 * Wraps a route handler so every error leaves in the standard envelope.
 *
 * It reads the request before the handler runs. With Cache Components,
 * reading the request makes Next.js run a GET handler per request instead of
 * prerendering it at build time, so API handlers never need `connection()`,
 * which only works inside the Next.js server (and not in the API tests).
 */
export function withErrorHandling<Context = unknown>(
  handler: (request: Request, context: Context) => Promise<Response>,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, context) => {
    let route = "API route";
    try {
      route = `${request.method} ${new URL(request.url).pathname}`;
      assertSameOrigin(request, () => env().APP_URL);
      return await handler(request, context);
    } catch (error) {
      // Let Next.js's own control-flow errors (prerender bail-outs,
      // redirects) through untouched.
      unstable_rethrow(error);
      return toErrorResponse(error, route);
    }
  };
}

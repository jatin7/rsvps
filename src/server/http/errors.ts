import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import type { ErrorCode, ErrorEnvelope } from "@/lib/api/error-envelope";

/** An error that is safe to show to the caller, with its HTTP status. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields?: Record<string, string[]>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const notFound = (message = "Not found.") =>
  new ApiError(404, "not_found", message);

export function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
  fields?: Record<string, string[]>,
): Response {
  const body: ErrorEnvelope = {
    error: { code, message, ...(fields ? { fields } : {}) },
  };
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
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
export function toErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return errorResponse(error.status, error.code, error.message, error.fields);
  }
  if (error instanceof ZodError) {
    return errorResponse(
      422,
      "validation",
      "Some fields are invalid.",
      fieldErrors(error),
    );
  }
  console.error("Unhandled error in API route:", error);
  return errorResponse(
    500,
    "internal_error",
    "Something went wrong. Please try again.",
  );
}

/** Wraps a route handler so every error leaves in the standard envelope. */
export function withErrorHandling<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      // Let Next.js's own control-flow errors (prerender bail-outs,
      // redirects) through untouched.
      unstable_rethrow(error);
      return toErrorResponse(error);
    }
  };
}

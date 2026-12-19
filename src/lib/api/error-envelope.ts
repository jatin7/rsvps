/**
 * The one error shape every API response uses:
 * `{ "error": { "code", "message", "fields?" } }`.
 * `fields` maps a field name to its messages, for validation errors.
 */
export type ErrorCode =
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "email_not_verified"
  | "invalid_token"
  | "not_found"
  | "conflict"
  | "payload_too_large"
  | "rate_limited"
  | "internal_error"
  | "service_unavailable";

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string[]>;
  };
}

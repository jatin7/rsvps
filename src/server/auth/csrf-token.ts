// CSRF token for signed-in requests. It is an HMAC of the session's id, so it
// can't be guessed or reused for another session, and nothing needs storing.
// The page gets it from sign-in or GET /api/v1/auth/csrf and sends it as the
// `x-csrf-token` header on every request that changes data. A forged request
// from another site can't read it (cross-origin reads are blocked), so it
// can't send it. This is in addition to the Origin check in
// src/server/http/csrf.ts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";

export const CSRF_HEADER = "x-csrf-token";

export function csrfTokenFor(sessionId: string): string {
  return createHmac("sha256", env().BETTER_AUTH_SECRET)
    .update(`csrf:${sessionId}`)
    .digest("base64url");
}

export function isValidCsrfToken(sessionId: string, given: string | null) {
  if (!given) return false;
  const expected = Buffer.from(csrfTokenFor(sessionId));
  const actual = Buffer.from(given);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// The limits, one place, per route (ticket 12). Change a number here and the
// tests in tests/api/rate-limits.test.ts show what it affects. "ip" rules key
// on the client address, "email" rules on the address typed into the form,
// whether or not it has an account, so a limit never tells the two apart.
import type { RateLimitRule } from "./limiter";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const RULES = {
  login: { name: "login.ip", limit: 20, windowMs: 15 * MINUTE },
  signupIp: { name: "signup.ip", limit: 10, windowMs: HOUR },
  signupEmail: { name: "signup.email", limit: 3, windowMs: HOUR },
  resendIp: { name: "resend-verification.ip", limit: 10, windowMs: HOUR },
  resendEmail: { name: "resend-verification.email", limit: 3, windowMs: HOUR },
  // Per signed-in user, so one account can't flood the system with events.
  eventCreate: { name: "event-create.user", limit: 30, windowMs: HOUR },
  // Per signed-in user: each upload makes the server decode and re-encode an image.
  flyerUpload: { name: "flyer-upload.user", limit: 30, windowMs: HOUR },
  resetIp: { name: "password-reset.ip", limit: 10, windowMs: HOUR },
  resetEmail: { name: "password-reset.email", limit: 3, windowMs: HOUR },
  /** Verifying an email and confirming a reset: tokens can't be guessed, this is housekeeping. */
  tokenConfirm: { name: "token-confirm.ip", limit: 30, windowMs: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/**
 * Failed sign-ins per account (see login-lockout.ts): after `freeFailures`
 * the account waits `firstDelayMs`, doubling with each further failure up to
 * `maxDelayMs`. Failures older than `windowMs` are forgotten.
 */
export const LOGIN_LOCKOUT = {
  bucket: "login-failed.account",
  freeFailures: 5,
  firstDelayMs: MINUTE,
  maxDelayMs: 15 * MINUTE,
  windowMs: 15 * MINUTE,
} as const;

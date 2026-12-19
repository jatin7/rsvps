// Applying a rule to a request: refuse with 429 and Retry-After, and log the
// throttling without personal data (the rule's name only, never the key).
import { ApiError } from "@/server/http/errors";
import { consume, type RateLimitRule } from "./limiter";

export function tooManyRequests(
  ruleName: string,
  retryAfterSeconds: number,
): ApiError {
  console.warn(
    JSON.stringify({
      event: "rate_limited",
      rule: ruleName,
      retryAfterSeconds,
    }),
  );
  const minutes = Math.ceil(retryAfterSeconds / 60);
  const wait =
    retryAfterSeconds < 60
      ? "a minute"
      : minutes === 1
        ? "a minute"
        : `${minutes} minutes`;
  return new ApiError(
    429,
    "rate_limited",
    `Too many attempts. Try again in ${wait}.`,
    undefined,
    { "Retry-After": String(retryAfterSeconds) },
  );
}

/**
 * Counts an attempt for `value` under `rule`; throws 429 when over the limit.
 * A missing `value` (no client address) skips the check: see clientIpForLimits.
 */
export async function enforce(
  rule: RateLimitRule,
  value: string | undefined,
  now: Date,
): Promise<void> {
  if (!value) return;
  const result = await consume(rule, value, now);
  if (!result.allowed)
    throw tooManyRequests(rule.name, result.retryAfterSeconds);
}

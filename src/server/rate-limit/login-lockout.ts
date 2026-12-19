// Progressive delay and temporary lockout after failed sign-ins (ticket 12).
//
// Failures are counted per email address, whether or not an account exists,
// so being locked out never reveals that it does. While locked, attempts are
// refused without checking the password (even a correct one, which would
// otherwise tell an attacker they guessed it) and are not counted, so nobody
// can keep someone else's account locked by hammering it: the longest wait
// is `maxDelayMs`, from the last counted failure.
import { LOGIN_LOCKOUT as L } from "./rules";
import { clear, record, recentAttempts } from "./limiter";

/** Seconds the account must still wait, or 0 if it may try now. */
export async function lockoutSecondsLeft(
  email: string,
  now: Date,
): Promise<number> {
  const failures = await recentAttempts(L.bucket, email, L.windowMs, now);
  const n = failures.length;
  if (n < L.freeFailures) return 0;
  const delay = Math.min(
    L.firstDelayMs * 2 ** (n - L.freeFailures),
    L.maxDelayMs,
  );
  const until = failures[0]!.getTime() + delay;
  return Math.max(0, Math.ceil((until - now.getTime()) / 1000));
}

export const recordLoginFailure = (email: string, now: Date) =>
  record(L.bucket, email, now);

export const clearLoginFailures = (email: string) => clear(L.bucket, email);

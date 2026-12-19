# Rate limiting and abuse protection

Ticket 12 (RSVP-21). The limiter is a shared module,
`src/server/rate-limit/`, that the auth endpoints use now and the public RSVP
endpoints will use in ticket 31.

## How it works

- **Sliding window, on PostgreSQL** (no Redis to run). Every allowed attempt
  is a row in `rate_limit_event`; a key may make `limit` attempts in any
  `windowMs` span. Refused attempts are not recorded, so hammering a limit
  doesn't extend it.
- **Atomic.** The count-then-insert step holds a per-key advisory lock, so a
  burst of simultaneous requests can't all squeeze through (tested: 12 at
  once, 3 allowed).
- **No personal data.** The key is an HMAC (`BETTER_AUTH_SECRET`) of the
  address or email. Rows older than a day are deleted whenever the limiter
  runs.
- **Over the limit:** `429` with `{ "error": { "code": "rate_limited",
  "message": "Too many attempts. Try again in N minutes." } }` and a
  `Retry-After` header in seconds (when the oldest counted attempt leaves the
  window).
- **Logging:** one JSON line per refusal, `{"event":"rate_limited","rule":
  "login.ip","retryAfterSeconds":412}`. The rule's name only: never an email,
  address or password.

## Limits

All in [`src/server/rate-limit/rules.ts`](../src/server/rate-limit/rules.ts),
one entry per route.

| Route | Per client address | Per email typed |
|---|---|---|
| `POST /auth/login` | 20 per 15 min | lockout, below |
| `POST /auth/signup` | 10 per hour | 3 per hour |
| `POST /auth/resend-verification` | 10 per hour | 3 per hour |
| `POST /auth/password-reset/request` | 10 per hour | 3 per hour |
| `POST /auth/verify-email`, `/password-reset/confirm` | 30 per 15 min (shared) | |

**Login lockout, per account.** Five failed sign-ins are free. The sixth
attempt must wait a minute; every further failure doubles the wait (2, 4, 8
minutes) up to 15 minutes, counted from the last failure. Failures older than
15 minutes are forgotten, and a successful sign-in clears them.
While locked, attempts are refused **without checking the password** (even a
correct one, which would tell an attacker they guessed it) and **are not
counted**, so nobody can keep another person's account locked by hammering
it: the longest wait is 15 minutes.

## No enumeration

No auth endpoint reveals whether an email is registered:

- Limits and lockouts are counted for **the email as typed**, whether or not
  an account exists, so the 429s come at the same attempt for both. Tests run
  the same sequence for a registered and an unregistered address on every
  endpoint and compare every status and body.
- Signup, resend and reset request answer the same 202 for any address;
  login answers the same 401 for unknown email, wrong password, disabled
  account and no password (ticket 10).
- Timing: the slow part of the difference, sending an email, no longer
  happens during the request (`sendInBackground`, `src/server/email/
  background.ts`), and signup and login hash a password in every case. What
  remains is a few milliseconds of database work, below network noise. It is
  not constant-time to the microsecond, and the tests don't claim it is.

## The client address

`clientIpForLimits(request)` takes the **last** entry of `x-forwarded-for`:
the one our own proxy (Caddy) wrote. Caddy replaces any header a client sends
with the real address; even if a proxy appended instead, an earlier entry
could only have been typed by the caller. Without the header (tests, direct
calls) address limits are skipped, which is safe because the app listens
only on localhost behind Caddy. Per-email limits and the lockout still apply.

## Adding a limit to a route

```ts
import { enforce } from "@/server/rate-limit/enforce";

const now = new Date();
await enforce(RULES.myRoute, clientIpForLimits(request), now); // throws 429
```

Add the rule to `rules.ts`, call `enforce` before the work, and add a test
beside the ones in `tests/api/rate-limits.test.ts`. For public endpoints
(ticket 31) key on the address and on the thing being protected (the invite
code, for example).

## Known limits of this design

- Behind a shared address (an office, a mobile carrier) many people share an
  address counter. The numbers are generous for sign-in and tight for emails.
- A determined attacker with many addresses can still try one password per
  account per address: the per-account lockout is what stops that.
- Locking an account is a way to annoy its owner for up to 15 minutes. The
  alternative (no lockout) leaves passwords open to guessing; the owner can
  still reset the password by email.

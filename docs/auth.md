# Accounts, sign-in and sessions

Tickets 09 (RSVP-18, sign-up), 10 (RSVP-19, sign-in), 11 (RSVP-20, password reset) 12 (RSVP-21, abuse protection, see [rate-limiting](rate-limiting.md)) and 13 (RSVP-22, roles, see [rbac](rbac.md)). Decision: [ADR-002](adr/002-registration.md) (who can
register) and [ADR-011](adr/011-auth-library.md) (our own auth code).

## Sign-up

| Endpoint | Body | Answer |
|---|---|---|
| `POST /api/v1/auth/signup` | `{ name, email, password }` | `202 { "status": "check_your_email" }` |
| `POST /api/v1/auth/verify-email` | `{ token }` | `200 { "status": "verified" }`, or `400 invalid_token` |
| `POST /api/v1/auth/resend-verification` | `{ email }` | `202 { "status": "check_your_email" }` |

- **`SIGNUP_MODE`** (`open`, the default, or `invite_only`; ADR-002). In
  invite-only mode signup answers `403 forbidden`. The page shows a notice.
- **Password:** 12 to 128 characters, hashed with Argon2id. No breached-password
  check yet (optional in the ticket).
- **Email:** trimmed and lower-cased; unique ignoring case.
- New accounts get the USER role and an unverified email.

### No account enumeration

Signing up with an address that already has an account answers exactly as a
new signup does: same status, same body, similar time (the password is hashed
in both cases). The difference reaches only the inbox: a new address gets the
"Confirm your email address" link; an existing one gets "You already have an
account" (at most one a day). Resend answers the same for unknown, verified
and unverified addresses. The "check your email" page never shows the address
and the address is never put in a URL.

### Tokens

A verification link carries 256 random bits. Only its SHA-256 is stored
(`auth_token`). It works once and for 24 hours; a spent, expired, wrong or
other-purpose token all answer `400 invalid_token`. Spending a token is one
`UPDATE ... WHERE unused AND not expired RETURNING`, so two requests with the
same link can't both succeed. A resend ends older unused links, so only the
newest works.

Every endpoint here is rate limited: [rate-limiting](rate-limiting.md).

## Sign-in and sessions

| Endpoint | Body | Answer |
|---|---|---|
| `POST /api/v1/auth/login` | `{ email, password }` | `200 { user, csrfToken }` and the session cookie, or `401 unauthorized` "Invalid email or password." |
| `POST /api/v1/auth/logout` | none | `204`, session ended, cookie cleared. Needs the CSRF token |
| `GET /api/v1/auth/csrf` | none | `200 { csrfToken }` for the current session |

- **One failure answer.** Unknown email, wrong password, a disabled account
  and an account with no password all answer the same 401, after a password
  hash was checked in every case (a decoy hash stands in when there is none),
  so neither the body nor the time says which it was. Failures are audited
  (`auth.login_failed`) with a reason class, never the address or password.
- **Unverified users can sign in.** They see a banner and every protected API
  still answers 403 `email_not_verified` (see below).
- **Cookie `rsvp_session`:** 256 random bits, only the SHA-256 stored;
  `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` whenever `APP_URL` is
  `https://` (it is in production).
- **Rotation.** Signing in ends the session the browser presented and issues
  a new token, so a token planted before sign-in is worthless.
- **Timeouts.** Absolute: 30 days from sign-in. Idle: 7 days without a
  request (activity is recorded at most every 5 minutes). Both are checked on
  every request.
- **Disabled users.** Every request re-reads the user's status, so a disabled
  user's live session gets 401 on its next request. Nothing needs to be
  revoked first (`endAllSessions()` exists for password changes, ticket 11).
- **Logout** marks the session revoked in the database; a saved copy of the
  cookie is refused afterwards.

### CSRF

Three layers, all on by default:

1. `SameSite=Lax` on the session cookie.
2. The `Origin` header must match `APP_URL` on every POST, PUT, PATCH and
   DELETE (`src/server/http/csrf.ts`; the check is in `withErrorHandling`).
3. **A per-session token.** Every request that changes data through
   `withUser` must send `x-csrf-token`: an HMAC of the session id that
   sign-in returns (and `GET /api/v1/auth/csrf` re-issues). Missing or wrong
   token: `403 forbidden`. Reads need none. Pages call
   `sendJson(url, body, method, { csrf: true })` (`src/lib/forms.ts`), which
   fetches and remembers the token. Sign-in and sign-up themselves need no
   token: nobody is signed in yet, and the Origin check applies.

## Password reset

| Endpoint | Body | Answer |
|---|---|---|
| `POST /api/v1/auth/password-reset/request` | `{ email }` | `202 { "status": "reset_requested" }`, always |
| `POST /api/v1/auth/password-reset/confirm` | `{ token, newPassword }` | `200 { "status": "password_changed" }`, or `400 invalid_token` |

- **Same answer for every address.** Registered, unknown and disabled
  addresses all get the same 202 and body; only the inbox differs (a disabled
  account gets nothing).
- **Token:** 256 random bits, only the SHA-256 stored, single use, 30 minutes.
  A newer request ends the older link. A wrong, used, expired or
  other-purpose token all answer `400 invalid_token`. A password the rules
  reject (422) does not spend the link.
- **Confirming** sets the new Argon2id hash, ends **every** session of that
  user (all devices), and writes `user.password_reset` to the audit log
  (`user.password_reset_requested` for the request; never the token or the
  password). The user is not signed in afterwards: they sign in with the new
  password.
- Resetting through the link proves the inbox, so an unverified email becomes
  verified.
- A disabled account can't be reset (the token is spent, nothing changes).
- Pages: `/forgot-password`, `/reset-password?token=...` (removes the token
  from the address bar) and `/reset-password/success`. The login page links to
  "Forgot your password?".

## Protected endpoints

```ts
// app/api/v1/things/route.ts
export const POST = withUser(async (request, { user, now }) => { ... });
```

`withUser` (`src/server/auth/guard.ts`) reads the session cookie and runs the
handler only for a signed-in, ACTIVE user with a verified email:

- nobody signed in, or the session is unknown, ended, expired, idle or the
  user is disabled: `401 unauthorized`;
- a request that changes data without the session's CSRF token: `403 forbidden`;
- email not verified: `403 email_not_verified`;
- `withUser(handler, { allowUnverified: true })` lets an unverified user
  through, for endpoints like `GET /api/v1/me` that tell them to verify.

Handlers also get `now` (the clock is read once per request) and the `user`,
including `user.sessionId`.

## Pages

- `/signup` (the form, or an invite-only notice), `/signup/check-email` (with
  a "send a new link" form) and `/verify-email?token=...` (confirms on load,
  then removes the token from the address bar). The emailed link is
  `APP_URL/verify-email?token=...`.
- `/login`: one generic error for every failure.
- Every page in `app/(app)` goes through its layout, which checks the
  session (and the user's status) on every request and redirects to `/login`
  when there is none. The header's account menu signs out. Authorization by
  role (the `(admin)` pages) arrives with ticket 13.

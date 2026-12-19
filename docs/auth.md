# Accounts, sign-up and email verification

Ticket 09 (RSVP-18). Decision: [ADR-002](adr/002-registration.md) (who can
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

Rate limits on these endpoints arrive with ticket 12.

## Protected endpoints

```ts
// app/api/v1/things/route.ts
export const POST = withUser(async (request, { user, now }) => { ... });
```

`withUser` (`src/server/auth/guard.ts`) reads the session cookie and runs the
handler only for a signed-in, ACTIVE user with a verified email:

- nobody signed in, or the session is unknown, expired or ended: `401 unauthorized`;
- email not verified: `403 email_not_verified`;
- `withUser(handler, { allowUnverified: true })` lets an unverified user
  through, for endpoints like `GET /api/v1/me` that tell them to verify.

Sessions are rows in `session`; the cookie `rsvp_session` holds a random token
whose SHA-256 is stored. `createSession()` makes one; sign-in (ticket 10)
calls it. Until then only tests create sessions (`signedIn()`).

## Pages

`/signup` (the form, or an invite-only notice), `/signup/check-email` (with a
"send a new link" form) and `/verify-email?token=...` (confirms on load, then
removes the token from the address bar). The emailed link is
`APP_URL/verify-email?token=...`.

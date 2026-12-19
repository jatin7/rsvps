# ADR-011: Own auth code with Argon2id and database sessions (was: Better Auth)

- **Status:** Accepted
- **Date:** 2026-12-15
- **Decided by:** Product owner, 2026-12-19
- **Affects:** 06 (RSVP-15), 09–12 (RSVP-18 – RSVP-21), 46 (RSVP-55), 47 (RSVP-56)

## Context

We need email and password login with email verification, password reset, server-side sessions that can be revoked (disabling a user must log them out at once), TOTP MFA for admins, and later social sign-in. Hand-rolling authentication is risky.

## Decision

- **Better Auth**, with its Drizzle adapter, storing sessions in PostgreSQL. The session ID travels in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
- We use its email/password flow, email verification and password reset, sending mail through our `EmailPort`.
- We use its two-factor (TOTP) plugin for ticket 46 and its social providers for ticket 47.
- Roles stay in our own `role` and `user_role` tables (ticket 06). Authorization is our own policy module (ticket 13), not the library's.
- The library is wrapped in our own `auth` module, so the rest of the code never imports it directly.

## Consequences

- If the library ever has to be replaced, only the `auth` module changes.
- We still add our own rate limits and anti-enumeration rules (ticket 12) on top of the library's.

## Amendment, 2026-12-19: our own code on our own tables

Building ticket 09 showed that Better Auth does not fit the schema ticket 06 created and the rules the tickets set. It keeps its own user, account and verification tables and signs its own tokens, while we need: passwords on `app_user`, one-time tokens stored only as hashes in `auth_token`, identical answers for existing and new emails, and the API shape in the tickets. The product owner chose to build these ourselves.

- **Replaced:** Better Auth. Nothing of it is installed. Sign-in, sessions, password reset and the rest of tickets 10 to 12 are our code in `src/server/auth/`, on the tables from ticket 06.
- **Passwords:** Argon2id (`@node-rs/argon2`, library defaults), at least 12 characters.
- **Tokens and sessions:** 256 random bits; only the SHA-256 is stored (`auth_token.token_hash`, `session.token_hash`). The session token travels in an `HttpOnly`, `SameSite=Lax` (and `Secure` over HTTPS) cookie.
- **Unchanged:** server-side sessions that can be revoked, roles in our own tables, authorization in our own policy module (ticket 13), `EmailPort` for mail. MFA (ticket 46) will need a TOTP library, and social sign-in (ticket 47) an OAuth client; each ticket picks one.
- **Left as is:** the `BETTER_AUTH_SECRET` setting keeps its name for now; it is the app's secret and can be renamed in a later ticket.

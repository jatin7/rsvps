# ADR-011: Better Auth with database sessions

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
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

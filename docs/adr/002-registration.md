# ADR-002: Who can register

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 09 (RSVP-18), 41 (RSVP-50)

## Context

HLR §9 leaves open whether anyone may sign up or only people an admin invites. Guests never need an account either way.

## Decision

A setting, `SIGNUP_MODE`, controls signup:

- `open` (the default): anyone can register with email and password, and must verify their email before using the app.
- `invite_only`: the signup page is closed. Accounts are created only from admin invitations (ticket 41).

New accounts get the USER role. Only an admin can grant ADMIN or MANAGER.

## Consequences

- Both modes are tested, and switching between them needs no code change.
- Open signup depends on the abuse protection in ticket 12: rate limits, and responses that don't reveal whether an email is registered.

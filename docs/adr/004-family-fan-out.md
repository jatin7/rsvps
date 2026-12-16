# ADR-004: Every family member with an email gets the invitation

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 21 (RSVP-30), 25 (RSVP-34), 36 (RSVP-45)

## Context

A family is invited as one household, but several members may have their own email addresses. HLR §3.2 asks for all members to be notified. Some members, such as children, have no email at all.

## Decision

- Inviting a family sends one email to every **active** member who has an email address. Every email carries the same private household link.
- Members with no email are recorded as `SKIPPED_NO_EMAIL` and listed for the host. They are never dropped silently.
- Addresses on the suppression list (hard bounces and complaints, ticket 36) are skipped and reported the same way.
- The schema gets a nullable `family_member.notify_opt_out` column now. The opt-out feature itself is deferred.

## Consequences

- A household can receive several identical emails. That is intended.
- Adding opt-out later needs no migration.

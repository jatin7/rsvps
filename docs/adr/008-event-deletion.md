# ADR-008: Events are soft-deleted, then purged

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 14 (RSVP-23), 15 (RSVP-24), 38 (RSVP-47), 50 (RSVP-59)

## Context

A host may delete an event by mistake. Separately, guest data shouldn't be kept forever.

## Decision

- Deleting an event sets `deleted_at`. From then on:
  - the event disappears from every list
  - its links return "not found"
  - pending reminders stop
  - the deletion is recorded in the audit log
- Deleted events are kept for a grace period (proposed: 30 days; the final value is set in ticket 50). The retention job then purges the event, its invitations, RSVPs, history and flyer.
- No restore screen is planned. During the grace period, an operator can restore an event directly in the database.
- Deleting is not cancelling. A **cancelled** event stays visible to guests with a "cancelled" notice and accepts no RSVPs.

## Consequences

- Every query that reads events filters on `deleted_at IS NULL` by default (ticket 14).
- Storage use drops only after the grace period ends.

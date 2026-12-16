# ADR-003: The MANAGER role covers only assigned events

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 06 (RSVP-15), 13 (RSVP-22), 14 (RSVP-23), 42 (RSVP-51)

## Context

HLR §3.1 defines a MANAGER role but not how far it reaches. A platform-wide manager would see every user's events and families, which conflicts with families being private to their owner.

## Decision

A MANAGER has rights only on events they are assigned to, through `EventCollaborator`. The role grants nothing across the platform. A manager helps run the guest list; they don't change the event itself.

| Action on an event | Owner | Assigned MANAGER | Anyone else | ADMIN |
|---|---|---|---|---|
| View the event, dashboard and guest list | ✓ | ✓ | 404 | ✓ |
| Re-send or revoke existing invitations | ✓ | ✓ | 404 | ✓ |
| "Send reminder now"; export the guest CSV | ✓ | ✓ | 404 | ✓ |
| Invite a family | ✓ (own families only) | no | 404 | no |
| Edit, publish, cancel or delete the event | ✓ | no | 404 | ✓ |
| Add or remove collaborators | ✓ | no | 404 | ✓ |

- Users with no access get **404, not 403**, so the response doesn't reveal that the event exists.
- Families stay private. A manager sees invited households only by their display names on the dashboard.
- Every change to collaborators is audited.

## Consequences

- Ticket 42's policy tests cover every cell of this table.
- An organisation-wide manager role would need a new ADR.

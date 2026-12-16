# ADR-005: Any household member may answer; last write wins

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 24 (RSVP-33), 28 (RSVP-36), 29 (RSVP-37), 32 (RSVP-41)

## Context

Every member of an invited family receives the same household link (ADR-004), so more than one person may answer for the household.

## Decision

- Anyone with the household link may submit or change the household's RSVP. There is exactly one RSVP per household per event.
- The last write wins. Every change is appended to `rsvp_history` with its time and source (household link, general link or edit token).
- The dashboard shows the household's current answer. The host can see that household's change history.

## Consequences

- No locking or approval step, which keeps it simple for families.
- One member can overwrite another member's answer. We accept that; the history makes it visible.

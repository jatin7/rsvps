# ADR-006: Party size includes the person replying

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 28 (RSVP-36), 30 (RSVP-39), 32 (RSVP-41)

## Context

"Party size" is ambiguous: does it count the person filling in the form? The headcount the host gives the caterer depends on the answer.

## Decision

Party size is the total number of people attending, **including the person replying**. The form asks: "How many people are coming, including yourself?"

| Answer | Party size | Counts toward |
|---|---|---|
| YES | 1 or more | confirmed headcount |
| NO | 0 (set automatically) | nothing |
| MAYBE | optional; 1 or more if given | tentative headcount only |

Further rules:

- Party size may not exceed the event's maximum guests per RSVP.
- Attendee names: the first name (the person replying) is required for YES. The number of names may not exceed party size. Unnamed extra guests are allowed and shown as "+N guests".
- The server enforces every rule on every submission. The form only gives early feedback.

## Consequences

- Headcounts are the sum of party sizes, never a count of names.
- If the product owner wants every guest named, the names rule becomes "names = party size". That is a one-line validation change plus its tests.

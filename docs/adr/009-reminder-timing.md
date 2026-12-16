# ADR-009: Reminder timing, and events published late

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 38 (RSVP-47), 39 (RSVP-48)

## Context

Ticket 38 sends an automatic reminder 72 hours before an event to households whose answer is YES or MAYBE. Three questions are open:

- What does "72 hours" mean when daylight saving time changes in between?
- Who gets the reminder?
- What happens to an event published less than 72 hours before it starts?

## Decision

- **Timing:** the reminder is due at `starts_at − 72 hours`, measured as elapsed time. `starts_at` is stored as a `timestamptz`, so a DST change in the event's time zone doesn't move it. The event's time zone is used only to show times in the email.
- **Recipients:** households whose **current** answer is YES or MAYBE when the sweep sends the reminder. Eligibility is checked again just before each message goes out. Each recipient gets the automatic reminder at most once per event.
- **Late answers:** households that answer after the reminder went out don't get it. Their RSVP confirmation email already has the event details.
- **Late-published events:** an event published less than 72 hours before it starts gets no automatic reminder. The host can still use "Send reminder now" (ticket 39).
- **Cancelled or deleted events** never send reminders.

## Consequences

- Every rule is testable with `now` passed in as an argument. Test cases: exactly at the 72-hour mark, just before and just after it, across a DST change, an event published late, and an answer that changes from YES to NO after the reminder was queued.

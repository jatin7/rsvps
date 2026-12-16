# ADR-013: pg-boss job queue in PostgreSQL

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 36 (RSVP-45), 38 (RSVP-47), 43 (RSVP-52), 44 (RSVP-53), 50 (RSVP-59)

## Context

Emails, reminders, imports, exports and retention clean-up have to run in the background, survive restarts, and retry without sending twice. Adding Redis or a separate broker would mean one more thing to operate on a single server (ADR-001).

## Decision

- **pg-boss** stores jobs in PostgreSQL, in its own schema. The `worker` service consumes them.
- Recurring work, such as the reminder sweep and retention jobs, uses pg-boss schedules.
- Where possible, a job is queued in the **same transaction** as the business change that causes it. Otherwise nothing is sent for a change that rolled back.
- Every job that sends email carries an idempotency key, which is unique in `email_job`. A retry can never send a second email.

## Consequences

- There is one database to back up and monitor.
- Queue load lands on PostgreSQL. That is fine at this product's scale; ticket 51's load test will confirm it.

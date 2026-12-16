# ADR-015: Vitest against real PostgreSQL; Playwright for E2E

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 04 (RSVP-13), 05 (RSVP-14), and every ticket's tests

## Context

The rules that matter most only show up against a real database: one RSVP per household under concurrent submissions, headcounts derived on every read, and deadlines in the event's time zone. Mocked databases would pass tests that production fails.

## Decision

- **Vitest** for unit tests and API tests.
- **API tests call the HTTP API**, through the route handlers, against a **real PostgreSQL**: a local PostgreSQL install on the developer's machine (no Docker; see `docs/database.md`), a service container in CI. The database is never mocked.
- Each test runs in isolation, either in a transaction that is rolled back or in a fresh schema.
- **Email** is replaced at the `EmailPort` by an in-memory outbox, so tests can assert who would have received what.
- **Time** is passed in as `now`. Nothing reads the system clock directly, so deadlines and reminders are tested at exact instants.
- **Playwright** runs end-to-end tests for the main user journeys, plus **axe** accessibility checks.
- CI blocks a merge when tests fail.

## Consequences

- API tests are slower than unit tests but catch real bugs. Keep unit tests for pure logic.
- Developers need PostgreSQL 18 installed locally to run the API tests.

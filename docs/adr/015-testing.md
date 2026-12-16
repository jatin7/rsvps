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
- Each test file gets its own database, cloned from a migrated template at the start of the run, and every table except seeded reference data is emptied before each test. Data is really committed, so concurrent requests can be tested; files run in parallel without sharing data. (Ticket 04 chose this over transaction rollback, which can't test concurrent requests.)
- Route handlers are called in the test process with real `Request` objects, so handlers read the request rather than Next.js's `connection()`/`headers()`/`cookies()`, and auth and permission checks live in handler wrappers, not in Next.js middleware.
- **Email** is replaced at the `EmailPort` by an in-memory outbox, so tests can assert who would have received what.
- **Time** is passed in as `now`. Nothing in `src/` reads the system clock (a lint rule enforces it), so deadlines and reminders are tested at exact instants. Route handlers read the time once per request.
- **Playwright** runs end-to-end tests for the main user journeys, plus **axe** accessibility checks.
- CI blocks a merge when tests fail.

## Consequences

- API tests are slower than unit tests but catch real bugs. Keep unit tests for pure logic.
- Developers need PostgreSQL 18 installed locally, and a login with `CREATEDB`, to run the API tests. `docs/testing.md` has the rules and the setup.

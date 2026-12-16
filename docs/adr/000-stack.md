# ADR-000: Technology stack

- **Status:** Accepted
- **Date:** 2026-12-15
- **Decided by:** Product owner (stack chosen at kickoff)
- **Affects:** all tickets

## Context

The product is a mobile-first web app. It has a public RSVP flow that needs no login, a host dashboard, background email jobs and an admin area. Its core rule is one RSVP per household per event, and that rule must hold even when two submissions arrive at the same moment. The database has to enforce it, not application code.

## Decision

- **Language and runtime:** TypeScript on Node.js 24 LTS.
- **Web framework:** Next.js with the App Router. Public pages are server-rendered. The `/api/v1` HTTP API is built from route handlers.
- **Database:** PostgreSQL, the current stable major version (18 or later). We depend on PostgreSQL features:
  - `INSERT … ON CONFLICT … DO UPDATE` for the RSVP upsert
  - unique and partial unique indexes
  - `timestamptz`
  - the database-backed job queue (ADR-013)
- **Object storage:** S3-compatible storage for flyers and export files. The provider is in ADR-001.
- **Email:** a managed transactional email provider behind an `EmailPort` interface. The provider is chosen in ticket 36.
- **Package manager:** npm, which ships with Node.js. `package-lock.json` is committed and CI installs with `npm ci`. (Changed from pnpm on 2026-12-15 in ticket 02: the tickets use npm scripts, and npm needs nothing extra installed.)

## Consequences

- Moving off PostgreSQL later would mean rewriting the uniqueness and queue layers. We accept that.
- One language covers the UI, API, jobs and tests.
- Tests run against the HTTP API (ADR-015), so the web framework can change without rewriting them.

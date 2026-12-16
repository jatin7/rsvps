# RSVP

A web app for hosts to invite families to events and collect RSVPs. Guests answer from a link, with no account.

## Status

- **Ticket 01:** in progress. The architecture and product decisions are recorded, and most await product-owner sign-off.
- **Ticket 02:** done. The application skeleton is in place, with a health check and the standard error format, but no features yet.

## Getting started

You need Node.js 24 or later (see `.nvmrc`).

```sh
npm ci
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

The app refuses to start if a required setting in `.env.local` is missing or malformed, and says which one.

| Script | What it does |
|---|---|
| `npm run dev` | Development server with hot reload. |
| `npm run build` | Production build (`.next/standalone`, with static assets copied in). |
| `npm start` | Runs the production build. |
| `npm run lint` | ESLint. |
| `npm run typecheck` | Generates Next.js route types, then runs `tsc --noEmit`. |
| `npm test` | Vitest. |
| `npm run format` | Prettier. Use `format:check` to only check. |

`GET /api/health` reports the app version and whether the database answers. It returns 200 when the database is up and 503 when it is not.

## Code layout

| Path | Contents |
|---|---|
| `app/` | Pages and layouts. |
| `app/api/v1/` | Route handlers for the versioned API. Paths with no handler return a JSON 404. |
| `src/server/` | Server-only code: settings (`env.ts`), database, HTTP errors, and later domain services, auth, email and jobs. |
| `src/lib/` | Code shared by browser and server: utilities, validation schemas, API types. |
| `tests/` | Unit tests now; API and end-to-end tests from ticket 04. |
| `deploy/` | Server configuration (ADR-001). |

Import from `src/` with the `@/` alias, for example `import { env } from "@/server/env"`.

Every API error uses one format: `{ "error": { "code", "message", "fields?" } }`. Throw an `ApiError` (or let Zod validation fail) inside a handler wrapped in `withErrorHandling`. Any other error is logged on the server and answered with a generic 500, with no stack trace.

## How the work is organised

The build is planned as 54 tickets, in order, in the Jira project **RSVP** ([board](https://jatin7.atlassian.net/jira/software/c/projects/RSVP/boards/34/backlog)). Each ticket title starts with its build number (`01 ·`, `02 ·` …) and lists the tickets it depends on. Work through them in number order.

## Decisions

Architecture and product decisions are in [docs/adr](docs/adr/README.md). Read them before starting a ticket. When a decision changes, update its ADR and the tickets it lists under **Affects**.

## Stack

Next.js (App Router) and TypeScript, PostgreSQL, S3-compatible object storage, and a managed transactional email provider. It is deployed to a Linux server by GitHub Actions. See [ADR-000](docs/adr/000-stack.md) and [ADR-001](docs/adr/001-deployment-target.md).

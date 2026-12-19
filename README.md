# RSVP

A web app for hosts to invite families to events and collect RSVPs. Guests answer from a link, with no account.

## Status

- **Ticket 01:** done. The architecture and product decisions are recorded and signed off ([docs/adr](docs/adr/README.md)).
- **Ticket 02:** done. The application skeleton is in place, with a health check and the standard error format.
- **Ticket 03:** done. PostgreSQL with Drizzle, migrations, and a seed for the roles. No features yet.
- **Ticket 04:** done. The API test harness: real route handlers against a real PostgreSQL, one database per test file, a recording email port, and the clock as a parameter ([docs/testing.md](docs/testing.md)).
- **Ticket 05:** done. CI on every pull request, and deploys to production after approval, with rollback ([docs/deploy.md](docs/deploy.md)).
- **Ticket 08:** done. The app shell, design tokens, accessible base components, error pages and the form pattern ([docs/ui.md](docs/ui.md)).
- **Ticket 09:** done. Sign-up with email verification, and the guard for protected endpoints ([docs/auth.md](docs/auth.md)).
- **Ticket 10:** done. Sign-in, sign-out, session timeouts and CSRF tokens ([docs/auth.md](docs/auth.md)).
- **Ticket 11:** done. Password reset with single-use, 30-minute links that end every session ([docs/auth.md](docs/auth.md)).
- **Ticket 12:** done. Rate limits per address and per email, login lockout, and no email enumeration ([docs/rate-limiting.md](docs/rate-limiting.md)).
- **Ticket 13:** done. Roles, ownership checks (404 for what isn\'t yours), admin API and audit ([docs/rbac.md](docs/rbac.md)).
- **Ticket 14:** done. Event and collaborator tables, constraints and the soft-delete scope ([docs/database.md](docs/database.md)).
- **Ticket 15:** done. Event create, list, read, edit and soft delete ([docs/events-api.md](docs/events-api.md)).
- **Ticket 16:** done. Event create and edit screens with drafts, time zones and a theme-colour preview ([docs/ui.md](docs/ui.md)).
- **Ticket 17:** done. Rich-text event description, sanitized on the server with an allowlist ([docs/events-api.md](docs/events-api.md)).
- **Ticket 18:** done. Flyer upload with server-side checks, metadata stripped, stored on the server\'s disk ([docs/events-api.md](docs/events-api.md), [ADR-017](docs/adr/017-flyer-storage.md)).
- **Ticket 19:** done. Publish and cancel events, an unguessable invite link, and one place that says what each status allows ([docs/events-api.md](docs/events-api.md)).
- **Ticket 20:** done. My events list and the event page with Publish, Cancel, Delete and one-click copy of the invite link ([docs/events-api.md](docs/events-api.md)).

## Getting started

You need Node.js 24 or later (see `.nvmrc`) and PostgreSQL 18, installed directly (no Docker). [docs/database.md](docs/database.md) shows how to install it and create a development database. To see the emails the app sends, install Mailpit as [docs/email.md](docs/email.md) describes.

```sh
npm ci
cp .env.example .env.local   # then fill in the values
npm run db:migrate           # create the tables
npm run db:seed              # roles, plus a sample admin locally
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
| `npm run test:e2e` | Browser accessibility tests (axe, keyboard, 320 px). First run: `npx playwright install chromium` ([docs/ui.md](docs/ui.md)). |
| `npm test` | All tests. `test:unit` runs the unit tests only; `test:api` the API tests, which need PostgreSQL ([docs/testing.md](docs/testing.md)). |
| `npm run format` | Prettier. Use `format:check` to only check. |
| `npm run db:migrate` | Applies pending migrations. |
| `npm run db:seed` | Creates the roles, and locally a sample admin. |
| `npm run db:reset` | Drops everything, then migrates and seeds. Local databases only. |
| `npm run db:generate` | Writes a migration from schema changes. |
| `npm run release:bundle` | After a build, packs the release the server runs (`dist/`). `release:check` tries it ([docs/deploy.md](docs/deploy.md)). |

`GET /api/health` reports the app version and whether the database answers. It returns 200 when the database is up and 503 when it is not.

## Code layout

| Path | Contents |
|---|---|
| `app/` | Pages and layouts. |
| `app/api/v1/` | Route handlers for the versioned API. Paths with no handler return a JSON 404. |
| `src/server/` | Server-only code: settings (`env.ts`), database (`db/`), HTTP errors, and later domain services, auth, email and jobs. |
| `src/server/db/schema/` | Table definitions (Drizzle). |
| `drizzle/` | Generated SQL migrations. Committed and reviewed. |
| `scripts/` | Build and database commands. |
| `src/lib/` | Code shared by browser and server: utilities, validation schemas, API types. |
| `tests/` | `unit/` and `api/` tests, and `support/`, the API test harness ([docs/testing.md](docs/testing.md)). |
| `deploy/` | Server configuration (ADR-001), and `scripts/release.sh`, which deploys and rolls back on the server. |
| `.github/` | CI, deploy and rollback workflows, and Dependabot ([docs/deploy.md](docs/deploy.md)). |

Import from `src/` with the `@/` alias, for example `import { env } from "@/server/env"`.

Query the database through Drizzle (`db()` from `@/server/db/client`). SQL built from strings fails lint; see [docs/database.md](docs/database.md).

Every API error uses one format: `{ "error": { "code", "message", "fields?" } }`. Throw an `ApiError` (or let Zod validation fail) inside a handler wrapped in `withErrorHandling`. Any other error is logged on the server and answered with a generic 500, with no stack trace.

## Making a change

Work on a branch and open a pull request. It can merge only when CI's two checks pass, **Checks** and **Secret scan**; nobody can push to `main` directly. A merge deploys to production after a reviewer approves it. [docs/deploy.md](docs/deploy.md) covers deploys and rollbacks.

## How the work is organised

The build is planned as 54 tickets, in order, in the Jira project **RSVP** ([board](https://jatin7.atlassian.net/jira/software/c/projects/RSVP/boards/34/backlog)). Each ticket title starts with its build number (`01 ·`, `02 ·` …) and lists the tickets it depends on. Work through them in number order.

## Decisions

Architecture and product decisions are in [docs/adr](docs/adr/README.md). Read them before starting a ticket. When a decision changes, update its ADR and the tickets it lists under **Affects**.

## Stack

Next.js (App Router) and TypeScript, PostgreSQL, S3-compatible object storage, and a managed transactional email provider. It is deployed to a Linux server by GitHub Actions. See [ADR-000](docs/adr/000-stack.md) and [ADR-001](docs/adr/001-deployment-target.md).

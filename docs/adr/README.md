# Architecture Decision Records

Each file records one decision: the context, what was decided, and what follows from it.

**Status** is one of:

- **Proposed**: the recommended default, waiting for product-owner sign-off.
- **Accepted**: signed off. Build to it.
- **Superseded**: replaced by a later ADR, which it names.

To change a decision, edit its ADR, or add a new ADR that supersedes it. Then update the Jira tickets listed under **Affects**. Tickets are referred to as `build number (Jira key)`, for example `28 (RSVP-36)`.

| ADR | Decision | Status |
|---|---|---|
| [000](000-stack.md) | Technology stack | Accepted |
| [001](001-deployment-target.md) | Deploy to our own Linux server with GitHub Actions, without Docker | Accepted; object storage in ADR-017 |
| [002](002-registration.md) | Open signup, with an "invite only" switch | Accepted |
| [003](003-manager-scope.md) | The MANAGER role covers only assigned events | Accepted |
| [004](004-family-fan-out.md) | Every family member with an email gets the invitation | Accepted |
| [005](005-who-speaks-for-the-family.md) | Who may submit and replace a household RSVP | Accepted |
| [006](006-party-size.md) | Party size includes the person replying | Accepted |
| [007](007-invite-links.md) | A general event link and private household links | Accepted |
| [008](008-event-deletion.md) | Events are soft-deleted, then purged | Accepted |
| [009](009-reminder-timing.md) | Reminder timing, and events published late | Accepted |
| [010](010-orm.md) | Drizzle ORM and SQL migrations | Accepted |
| [011](011-auth-library.md) | Own auth code with Argon2id and database sessions (Better Auth dropped, amended 2026-12-19) | Accepted |
| [012](012-validation.md) | Zod for validation | Accepted |
| [013](013-job-queue.md) | pg-boss job queue in PostgreSQL | Accepted |
| [014](014-rich-text.md) | TipTap editor and server-side sanitize-html | Accepted |
| [015](015-testing.md) | Vitest against real PostgreSQL; Playwright for E2E | Accepted |
| [016](016-ui-kit.md) | Tailwind CSS and shadcn/ui (Radix) | Accepted |

New ADRs start from [template.md](template.md).
| [017](017-flyer-storage.md) | Flyers on the server's disk, behind a storage interface | Accepted (delegated) |

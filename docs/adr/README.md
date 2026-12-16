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
| [001](001-deployment-target.md) | Deploy to our own Linux server with GitHub Actions, without Docker | Accepted; object storage still to choose |
| [002](002-registration.md) | Open signup, with an "invite only" switch | Proposed |
| [003](003-manager-scope.md) | The MANAGER role covers only assigned events | Proposed |
| [004](004-family-fan-out.md) | Every family member with an email gets the invitation | Proposed |
| [005](005-who-speaks-for-the-family.md) | Any household member may answer; last write wins | Proposed |
| [006](006-party-size.md) | Party size includes the person replying | Proposed |
| [007](007-invite-links.md) | A general event link and private household links | Proposed |
| [008](008-event-deletion.md) | Events are soft-deleted, then purged | Proposed |
| [009](009-reminder-timing.md) | Reminder timing, and events published late | Proposed |
| [010](010-orm.md) | Drizzle ORM and SQL migrations | Proposed |
| [011](011-auth-library.md) | Better Auth with database sessions | Proposed |
| [012](012-validation.md) | Zod for validation | Proposed |
| [013](013-job-queue.md) | pg-boss job queue in PostgreSQL | Proposed |
| [014](014-rich-text.md) | TipTap editor and server-side sanitize-html | Proposed |
| [015](015-testing.md) | Vitest against real PostgreSQL; Playwright for E2E | Proposed |
| [016](016-ui-kit.md) | Tailwind CSS and shadcn/ui (Radix) | Proposed |

New ADRs start from [template.md](template.md).

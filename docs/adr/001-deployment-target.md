# ADR-001: Deployment target: our own Linux server, deployed by GitHub Actions

- **Status:** Accepted. Object storage is still to be chosen.
- **Date:** 2026-12-15. Revised the same day: no Docker, and the server's existing PostgreSQL is used. Revised 2026-12-16 (ticket 05): the pipeline as built, no staging for now.
- **Decided by:** Product owner
- **Affects:** 02 (RSVP-11), 05 (RSVP-14), 18 (RSVP-27), 36 (RSVP-45), 48 (RSVP-57), 53 (RSVP-62)

## Context

The product owner provided a server: Ubuntu 26.04 LTS, 2 vCPU, about 6 GB RAM. They want GitHub Actions to deploy to it, and the software installed directly on the server, not in containers. The server already runs PostgreSQL 18, which has an empty `rsvp` database for this app.

The app needs:

- the Next.js web process
- a background worker for email jobs and the reminder sweep
- PostgreSQL
- object storage for flyers and exports
- HTTPS

## Decision

**Runtime.** Everything runs directly on the server, with no Docker or other containers.

| Component | How it runs |
|---|---|
| Node.js 24 LTS | Installed from the NodeSource apt repository, at `/usr/bin/node`. |
| `rsvps-web` | A systemd service that runs the Next.js standalone build (`server.js`) on `127.0.0.1:3000` as the `deploy` user. |
| `rsvps-worker` | A systemd service that runs `worker/index.mjs`: pg-boss consumers and the reminder scheduler (ADR-013). |
| PostgreSQL 18 | The server's existing PostgreSQL. The app uses database `rsvp` and logs in as `rsvp_app`, which can create tables in schema `public`. |
| Caddy | Installed from Caddy's apt repository. It is the reverse proxy for `rsvp.itmfx.co`, with automatic HTTPS from Let's Encrypt. |
| Object storage | Not decided yet; see "Still to decide". |

The service and proxy configuration is kept in [`deploy/`](../../deploy/README.md) in this repository.

**Layout on the server:**

| Path | Contents |
|---|---|
| `/opt/rsvps/.env` | Application secrets: `DATABASE_URL`, `APP_URL`, `BETTER_AUTH_SECRET`. Owner `deploy`, mode `600`. |
| `/opt/rsvps/releases/<commit sha>/` | One release: `server.js`, `.next/`, `node_modules/`, `migrate/index.mjs`, `drizzle/`, and `.env.production` holding only `APP_VERSION`. `worker/index.mjs` arrives with the background jobs. |
| `/opt/rsvps/current` | A symlink to the live release. Both services run from it. |
| `/opt/rsvps/releases.log` | One line per deploy or rollback. |

**Pipeline (GitHub Actions):**

1. **On every pull request:** lint, type-check, run unit and API tests against a PostgreSQL service container on the GitHub runner, build, and try the release bundle against that database. A separate job scans every commit for secrets (gitleaks). Containers on GitHub's runners are only for CI; nothing runs in containers on the server. The `main` branch rule accepts changes only through pull requests whose checks pass, with no bypass.
2. **On merge to `main`:** build the release bundle on the runner using Node 24: the Next.js standalone output, the worker and the migration script. The runner and the server are both x86-64 Linux, so the bundle runs on the server as built.
3. **Deploy**, in the GitHub environment `production`, which only `main` may use and which needs a reviewer's approval. The job sends `deploy/scripts/release.sh` over SSH and runs it as `deploy`:
   1. Copy the bundle and unpack it into `releases/<sha>`.
   2. Run `node migrate/index.mjs migrate`, then `seed` (roles only).
   3. Point `current` at the new release and restart both services.
   4. Check `/api/health` on the server at `127.0.0.1:3000`: status `ok` and this release's commit as the version. If the check fails, point `current` back at the previous release and restart. (The check can also go through Caddy once DNS exists.)
4. Keep the last five releases.
5. **Rollback** is a manual workflow, with the same approval: it points `current` at an earlier release still on the server and restarts. It does not roll back migrations, so migrations must keep the previous release working (expand, then contract; ADR-010).
6. **No staging for now** (product owner, 2026-12-16). Merges go to production behind the approval. Preview environments per pull request are not possible on this server.

How to deploy, approve and roll back: [docs/deploy.md](../deploy.md).

**Secrets:**

- The GitHub environment `production` holds `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` and `DEPLOY_HOST` as secrets, and `DEPLOY_USER` as a variable.
- Application secrets exist only in the server's `.env`. They are never in the repository or in GitHub.
- The `deploy` user logs in with an SSH key only; it has no password. Through sudo it may only restart and check `rsvps-web` and `rsvps-worker`.

The manual workflow **Server check** (`.github/workflows/server-check.yml`) confirms that GitHub Actions can reach the server.

## Still to decide

- **Object storage, before ticket 18.** Options:
  - local disk under `/opt/rsvps/storage`, behind the `StoragePort` interface
  - Garage, an S3-compatible server installed directly on the server
  - an external S3-compatible bucket
- **Email provider**, in ticket 36.
- **DNS:** an A record pointing `rsvp.itmfx.co` at the server. Caddy gets the certificate as soon as the record exists.
- **Network and login hardening of the server**, in ticket 53.

## Consequences

- We run PostgreSQL ourselves, so backups and restore drills (ticket 53) are our job, not a provider's.
- A single server is a single point of failure. Meeting the 99.9% availability target (HLR §5) depends on ticket 53.
- Rollback means pointing `current` at the previous release. That only works if migrations stay backwards-compatible (expand, then contract; ADR-010).
- Node.js and Caddy come from their own apt repositories. Ubuntu's automatic updates cover only Ubuntu's own packages, so updating Node.js and Caddy is a manual task, or ticket 53 adds those repositories to the automatic updates.
- Other software on the server must leave ports 80 and 443 (Caddy) and 3000 (the app) free.

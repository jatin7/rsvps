# ADR-001: Deployment target: our own Linux server, deployed by GitHub Actions

- **Status:** Accepted (approach). Server details are pending.
- **Date:** 2026-12-15
- **Decided by:** Product owner
- **Affects:** 02 (RSVP-11), 05 (RSVP-14), 18 (RSVP-27), 36 (RSVP-45), 48 (RSVP-57), 53 (RSVP-62)

## Context

The product owner will provide a server for the application and wants GitHub Actions to deploy it. The app needs:

- the Next.js web process
- a background worker for email jobs and the reminder sweep
- PostgreSQL
- object storage for flyers and exports
- HTTPS

## Decision

**Runtime.** Docker Engine with Docker Compose on the server, one Compose project per environment.

**Services:**

| Service | What it runs |
|---|---|
| `web` | The Next.js production build (`output: "standalone"`). |
| `worker` | The same image with a different command: pg-boss consumers and the reminder scheduler. |
| `db` | PostgreSQL on a named volume, reachable only inside the Docker network. A managed PostgreSQL can replace it later by changing `DATABASE_URL`. |
| `proxy` | Caddy as the reverse proxy, with automatic HTTPS from Let's Encrypt. |
| `storage` | MinIO, an S3-compatible store, on the same server. Any S3-compatible bucket can replace it through configuration. |

**Pipeline (GitHub Actions):**

1. **On every pull request:** lint, type-check, run unit and API tests against a PostgreSQL service container, and build.
2. **On merge to `main`:** build the Docker image and push it to GitHub Container Registry (GHCR), tagged with the commit SHA.
3. **Deploy:** connect to the server over SSH as a dedicated `deploy` user, with an SSH key stored as a GitHub Actions secret. Then pull the image, run database migrations, restart `web` and `worker`, and check `/api/health`.
4. **Production deploys** go through a GitHub environment that needs manual approval.

**Secrets:**

- Application secrets live on the server in a `.env` file (owner `deploy`, mode `600`) and in GitHub environment secrets. They are never committed to the repository.
- Servers are reached with SSH keys, not passwords. Password login for the `deploy` user is disabled.

**Environments.** We start with one environment on the provided server. Staging comes later, when a second server or a second Compose project is set up.

## Still to confirm

- Server OS and size. Ubuntu LTS (24.04 or 26.04) with 2 vCPU and 4 GB RAM is a comfortable minimum.
- The domain name(s) that will point at the server, for HTTPS.
- Whether Docker is already installed, and whether ports 80 and 443 are free.
- The email provider (ticket 36). Any provider with a send API and bounce webhooks will do, for example Amazon SES, Postmark or Resend.

## Consequences

- We run PostgreSQL ourselves, so backups and restore drills (ticket 53) are our job, not a provider's.
- A single server is a single point of failure. Meeting the 99.9% availability target (HLR §5) depends on ticket 53, and possibly on moving to a managed database later.
- Rollback means redeploying the previous image tag. That only works if migrations stay backwards-compatible (expand, then contract).

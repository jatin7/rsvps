# ADR-017: Flyers are stored on the server's disk, behind a storage interface

- **Status:** Accepted, on delegated authority (the product owner said to continue without asking; this was left open in ADR-001). Easy to revisit: only one file changes.
- **Date:** 2026-12-19
- **Decided by:** Claude, delegated by the product owner
- **Affects:** 18 (RSVP-27), 27 (RSVP-38), 53 (backups), the deploy

## Context

ADR-001 left object storage open: local disk behind a `StoragePort`, Garage (an S3-compatible server on the same machine), or an external S3-compatible bucket. Flyers are one image per event, at most 5 MB after our checks, so a few gigabytes at most for a long time. The app runs on one server; `rsvps-web.service` may already write to `/opt/rsvps` (`ReadWritePaths`).

## Decision

Store flyers as files under `STORAGE_DIR` (default `/opt/rsvps/storage` in production, `./storage` in development), behind a small `StoragePort` interface (`put`, `get`, `delete`) in `src/server/storage/`. Another store (Garage, S3) is a new class implementing it, plus one line choosing it.

- **Private by construction.** The directory is not served by Caddy. Images leave only through the app: `GET /api/v1/events/:id/flyer` for the host now, and the public invite page for published events (ticket 27). That is the same protection as a private bucket with signed URLs: the app decides, on each request, who may see which image. The ticket's "CDN or signed URLs" is therefore not needed on one server; a CDN can be put in front of those routes later.
- **Keys are random** (`flyers/<32 random hex>.<jpg|png|webp>`), never the uploaded name, never derived from user input. A replaced flyer gets a new key, so a cached copy can't show an old image.
- **Survives deploys.** It lives beside `releases/` and `current/`, not inside a release.

## Consequences

- No new service to run, secret to guard or bill to pay; works in development and tests without anything installed.
- **Backups must include `/opt/rsvps/storage`** (ticket 53). Until then the files exist only on this disk.
- One server's disk is not shared: running two app servers would need a shared store (Garage or S3 behind the same interface).
- The server needs `/opt/rsvps/storage` to be writable by the `deploy` user. The app creates it on the first upload; no deploy change is needed.

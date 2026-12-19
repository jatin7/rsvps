# Deploying and rolling back

How a change gets to production, and how to undo a bad release. The
decisions behind it are in [ADR-001](adr/001-deployment-target.md).

## From change to production

```
branch → pull request → CI: "Checks" + "Secret scan" → merge → CI on main → approve → deploy
```

1. **Work on a branch** and open a pull request against `main`.
2. **CI runs** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)). The
   pull request can merge only when both checks pass:

   | Check | What it runs |
   | ----- | ------------ |
   | **Checks** | `npm ci`, `npm audit` of production dependencies (fails on high or critical), lint, type-check, formatting, `drizzle-kit check`, unit tests, API tests against PostgreSQL 18, the release script's tests, build, then the release bundle tried end to end, and a deploy and rollback rehearsed with it (below). |
   | **Secret scan** | [gitleaks](https://github.com/gitleaks/gitleaks) over every commit in the repository. |

   The `main` branch rule allows no direct pushes and no exceptions, not even
   for admins. A new push to the pull request cancels its older run.
3. **Merge.** CI runs again on `main` and keeps the release bundle.
4. **Approve the deploy.** The **Deploy to production** job waits for a
   reviewer of the `production` environment. In the run, choose **Review
   deployments**, tick `production`, then **Approve and deploy**.
5. **The deploy** copies the bundle to the server and runs
   [`deploy/scripts/release.sh`](../deploy/scripts/release.sh) `activate`:
   1. Unpack it into `/opt/rsvps/releases/<commit sha>/`.
   2. Migrate the database, then seed it (roles only; both are safe to repeat).
   3. Point `/opt/rsvps/current` at the release and restart `rsvps-web` and
      `rsvps-worker`.
   4. Check that `http://127.0.0.1:3000/api/health` answers `ok` with this
      release's commit as its version, for up to a minute.
   5. **If the check fails,** point `current` back at the release that was
      live, restart, and fail the job.
   6. Keep the newest five releases and delete older ones.

If the migration fails, nothing is switched: the live release keeps running.

## What is live?

- `GET /api/health` reports `app.version`, the commit of the live release.
- The **Server check** workflow (Actions tab) prints the live release, the
  releases kept on the server and the last five changes.

## Rolling back

Use this when a release misbehaves after it passed its health check.

1. Actions tab → **Rollback** → **Run workflow**, on `main`.
2. Leave **release** empty to go back to the release that was live before the
   current one, or enter the commit SHA of a release still on the server (the
   newest five are kept; the Server check workflow lists them).
3. Approve it as you would a deploy.

The workflow points `current` at that release, restarts the services and
runs the same health check. If the check fails, it returns to the release it
started from.

**Rehearsed in every CI run.** `deploy/scripts/rehearse-rollback.sh` runs
the real `release.sh` with the real bundle in a throwaway folder on the CI
runner: it deploys a previous release and then this one, rolls back to the
previous release and forward again, and checks after each step that
`/api/health` reports the expected version with the database ok. A stand-in
for `sudo` restarts `node server.js` the way systemd does. Nothing reaches
the server.

**The database is not rolled back.** Migrations stay applied, so every
migration must keep the previous release working: add first, remove later
(expand, then contract; [ADR-010](adr/010-orm.md)). A migration that breaks
the previous release makes rollback unsafe; fix forward instead.

**A release older than the newest five** is no longer on the server. Revert
the bad change in a pull request and merge it; that deploys a new release
built from the reverted code.

Afterwards, fix the problem on a branch and ship it the normal way. The next
deploy replaces the rolled-back release.

## Secrets and scanning

- **Deploy secrets** are in the GitHub environment `production`:
  `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST` and the variable
  `DEPLOY_USER`. Only jobs that run on `main` and are approved can read them.
- **Application secrets** are only in `/opt/rsvps/.env` on the server. The
  release bundle carries no `.env` file except `.env.production`, which holds
  only `APP_VERSION`, and the build refuses to ship any other.
- **Secret scanning:** gitleaks in CI, plus GitHub's secret scanning with push
  protection, which blocks a push that contains a known kind of secret.
- **Dependencies:** `npm audit` in CI, Dependabot alerts and security
  updates, and weekly Dependabot pull requests for npm packages and GitHub
  Actions. Each goes through CI like any other change.
- **GitHub Actions** are pinned to a full commit SHA, and the gitleaks
  download is checked against its SHA-256, so a moved tag can't change what
  runs.

## Not set up yet

- **Preview environments per pull request.** The server can't host them.
- **Health check through Caddy.** The deploy checks the app directly on the
  server. Once `rsvp.itmfx.co` points at the server and Caddy has its
  certificate, the check can also go through HTTPS.

## When something fails

| Where | What to do |
| ----- | ---------- |
| **Checks** | Open the failed step's log. Run the same `npm run` command locally. |
| **Secret scan** | Remove the secret from the branch's history, and treat it as leaked: rotate it. |
| Deploy: **Migrate** | The live release is untouched. Fix the migration on a branch. |
| Deploy: **health check** | It rolled back by itself. The service logs need admin access on the server: `journalctl -u rsvps-web`. |
| **Rollback** says a release isn't on the server | Pick one the error lists, or revert in a pull request. |

## Release bundle

`npm run build` and then `npm run release:bundle` produce `dist/release/`
and `dist/rsvps-release.tar.gz`:

| Path | Contents |
| ---- | -------- |
| `server.js`, `.next/`, `node_modules/` | The Next.js standalone server. |
| `migrate/index.mjs` | The database commands (`scripts/db.ts`), bundled: `node migrate/index.mjs migrate`, `seed`. |
| `drizzle/` | The migrations. |
| `.env.production` | `APP_VERSION=<commit sha>`, nothing else. |
| `worker/index.mjs` | Not yet: it comes with the background jobs. `rsvps-worker` stays idle until then. |

`npm run release:check` tries a bundle the way the server runs it: against a
throwaway database in `DATABASE_URL`, it migrates, seeds, starts
`server.js` and checks `/api/health`.

## Uploaded files (ticket 18)

Flyers are stored under `STORAGE_DIR`, by default `/opt/rsvps/storage` in
production ([ADR-017](adr/017-flyer-storage.md)). It sits beside `releases/`
and `current/`, so a deploy or rollback never touches it. The web service may
already write to `/opt/rsvps` (`ReadWritePaths`), and the app creates the
folder on the first upload, so there is nothing to set up. Caddy must never
serve this folder; images leave only through the app.

**Back this folder up** together with the database (ticket 53). Until then the
flyers exist only on this disk. Restoring the database without the folder
leaves events pointing at images that are gone; the app then shows those
events without a flyer.


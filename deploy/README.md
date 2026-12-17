# Server configuration

These files are installed on the server. The decisions behind them are in [ADR-001](../docs/adr/001-deployment-target.md).

| File | Installed at |
|---|---|
| `Caddyfile` | `/etc/caddy/Caddyfile` |
| `systemd/rsvps-web.service` | `/etc/systemd/system/rsvps-web.service` |
| `systemd/rsvps-worker.service` | `/etc/systemd/system/rsvps-worker.service` |
| `sudoers.d/rsvps-deploy` | `/etc/sudoers.d/rsvps-deploy` (mode 440) |

`scripts/release.sh` is not installed. The deploy, rollback and Server check workflows send it to the server over SSH and run it as `deploy`; see [docs/deploy.md](../docs/deploy.md). `scripts/release.test.sh` tests it, in CI, with stand-ins for `sudo`, `curl` and `node`. `scripts/rehearse-rollback.sh` then rehearses a real deploy and rollback with it in CI, against the real release bundle ([docs/deploy.md](../docs/deploy.md#rolling-back)).

## Setting up a new server

On Ubuntu 26.04 LTS:

1. Install Node.js 24 from the NodeSource apt repository (`node_24.x`), and Caddy from Caddy's stable apt repository.
2. Create the `deploy` user with no password. Put the public half of the GitHub Actions deploy key in `/home/deploy/.ssh/authorized_keys`.
3. Create `/opt/rsvps` and `/opt/rsvps/releases`, owned by `deploy`, mode 750.
4. In PostgreSQL, create the `rsvp` database and an `rsvp_app` login with a long random password. Grant `rsvp_app` `CONNECT`, `CREATE` and `TEMPORARY` on the database, and `USAGE` and `CREATE` on schema `public`.
5. Write `/opt/rsvps/.env` (owner `deploy`, mode 600):

   ```
   APP_URL=https://rsvp.itmfx.co
   DATABASE_URL=postgres://rsvp_app:<password>@127.0.0.1:5432/rsvp
   BETTER_AUTH_SECRET=<64 random hex characters>
   ```

6. Install the files above. Then run `systemctl daemon-reload`, `systemctl enable rsvps-web rsvps-worker` and `systemctl reload caddy`. The services stay idle until the first release creates `/opt/rsvps/current`.
7. In GitHub, create the `production` environment, limited to `main`. Add the secrets `DEPLOY_SSH_KEY` (private key), `DEPLOY_KNOWN_HOSTS` (the output of `ssh-keyscan -t ed25519 <host>`) and `DEPLOY_HOST`, and the variable `DEPLOY_USER=deploy`.
8. Add a required reviewer to the `production` environment, so deploys wait for approval.
9. Run the **Server check** workflow. The first merge to `main` then deploys the first release.

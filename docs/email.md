# Email

The app sends email through one interface, the **email port** (`src/server/email/port.ts`, [ADR-000](adr/000-stack.md)). Application code calls `emailPort().send({ to, template, data, idempotencyKey })` and never imports a mail library or a provider SDK. ESLint rejects `nodemailer` anywhere outside `src/server/email/`.

| Adapter | Used when | What it does |
|---|---|---|
| `MemoryEmailPort` (`memory.ts`) | API tests | Records each message in `outbox`; sends nothing. See [testing](testing.md#email). |
| `SmtpEmailPort` (`smtp.ts`) | Development, and production with `SMTP_HOST` set | Renders the template and sends it over SMTP. Locally that is Mailpit. |
| `UnconfiguredEmailPort` (`unconfigured.ts`) | Production with no `SMTP_HOST` | Reports `failed` and logs why, once. The server still starts. |

The managed provider is chosen in ticket 36 ([ADR-000](adr/000-stack.md)). A provider with an API gets its own adapter then; one with SMTP works today by setting the variables below.

## Local setup: Mailpit

Mailpit catches every email the app sends and shows it in a web page. Install it directly on your machine; the project uses no Docker.

| System | Install |
|---|---|
| Windows | `winget install axllent.mailpit` |
| macOS | `brew install mailpit`, then `brew services start mailpit` |
| Linux | The install script on [mailpit.axllent.org](https://mailpit.axllent.org/docs/install/) |

On Windows or when started by hand, run `mailpit`. It listens for mail on `127.0.0.1:1025` and serves the inbox at <http://localhost:8025>.

In development the app needs no email settings: with no `SMTP_HOST` it sends to Mailpit on port 1025. To check the setup:

```sh
npm run email:test -- you@example.test
```

The message appears in Mailpit. If Mailpit isn't running, the command prints `Email failed.` and the reason code (for example `ECONNECTION`), never the address.

## Settings

All optional (`.env.example`). A server without them still starts.

| Setting | Meaning |
|---|---|
| `EMAIL_FROM` | Sender, e.g. `RSVP <no-reply@example.com>`. Default `RSVP <no-reply@localhost>`. |
| `SMTP_HOST` | SMTP server. Unset: Mailpit in development, no sending in production. |
| `SMTP_PORT` | Default 587, or 465 when `SMTP_SECURE=true`. |
| `SMTP_SECURE` | `true` for TLS from the start (port 465). Default `false` (STARTTLS when offered). |
| `SMTP_USER`, `SMTP_PASSWORD` | Login, if the server needs one. The password lives only in `.env.local` or the server's `.env`. |

## Templates

`src/server/email/templates.ts` holds the shared layout (HTML and plain text) and one template per email:

| Template | Data |
|---|---|
| `verify-email` | `name`, `verifyUrl` |
| `password-reset` | `name`, `resetUrl` |
| `user-invite` | `inviterName`, `inviteUrl`, `name?` |

Data is checked against the template. Values are HTML-escaped, and links must be `http(s)`. Wrong data throws `EmailTemplateError`, a bug in the caller, which names the fields and never the values. To add an email, add an entry with a schema and a `render` function, and a test.

## Rules

- **Idempotency.** `idempotencyKey` says "this email, once". `SmtpEmailPort` skips a key it already sent in this process and derives the `Message-ID` from it, so a receiving server can spot a duplicate. Across restarts the job queue's unique key does it ([ADR-013](adr/013-job-queue.md)).
- **No secrets in logs.** Adapters log the template name and an error code only: never the recipient, the data or a token. Put a token in the link, not anywhere else.
- **Failure is a result.** A delivery failure returns `{ status: "failed" }` so the caller or job can retry. A bad template or data throws.

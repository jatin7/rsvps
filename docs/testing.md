# Testing

How this project is tested, and the rules every test follows. The decision
behind it is [ADR-015](adr/015-testing.md).

## Two kinds of test

| Kind | Folder | Runs with | What it covers |
| ---- | ------ | --------- | -------------- |
| Unit | `tests/unit/` | `npm run test:unit` | Pure logic: no database, no network. |
| API | `tests/api/` | `npm run test:api` | The HTTP API, through the real route handlers, against a real PostgreSQL. |

`npm test` runs both. End-to-end browser tests (Playwright) come later.

**Prefer API tests for behaviour.** The rules that matter most (one RSVP per
household, headcounts, deadlines) live in the database and the request path
as much as in the code. Keep unit tests for pure functions such as date
arithmetic or formatting.

## The rules

1. **Act through HTTP.** A test sends requests to the API. It never calls a
   service, repository or ORM function to do the thing under test.
2. **Assert on what a client could see.** Status codes, response bodies,
   headers, cookies, and what a *later* request returns. Never assert that an
   internal function or ORM method was called, and never read the database
   to check the result of the action under test.
3. **Nothing below the handler is replaced.** No mocks of services, the
   database, validation, auth or permission checks. They all run for real.
4. **One seam: outbound email.** The app sends email through the email port.
   In tests it records messages in `outbox`, and tests assert on them.
5. **The clock is a parameter.** Code in `src/` never reads the time; it
   takes `now: Date` as an argument. No fake timers or time-mocking
   libraries. A lint rule enforces this (see [Time](#time)).
6. **Factories only set up the "given".** They write straight to the test
   database so a test can start from a known state. The action and the
   assertions still go through HTTP.

## Writing an API test

```ts
import { describe, expect, it } from "vitest";
import { createApiClient, createVerifiedUser, outbox } from "../support";

const api = createApiClient();

describe("POST /api/v1/households", () => {
  it("creates a household that the owner can then read", async () => {
    const owner = await createVerifiedUser();
    // (from ticket 10: sign in as `owner` through the API first)

    const created = await api.post<{ id: string }>("/api/v1/households", {
      json: { name: "The Limas" },
    });
    expect(created.status).toBe(201);

    const read = await api.get(`/api/v1/households/${created.body.id}`);
    expect(read.body).toMatchObject({ name: "The Limas" });
  });
});
```

The example tests show the full pattern against a test-only route:
[`tests/api/example-users.test.ts`](../tests/api/example-users.test.ts) and
the route in [`tests/fixtures/app/api/test/users/route.ts`](../tests/fixtures/app/api/test/users/route.ts).

### The API client

`createApiClient()` matches a URL to the route file under `app/` the way
Next.js does, and calls the exported handler for the method with a real
`Request` and its route params. It returns `{ status, headers, body }`, with
`body` parsed when the response is JSON.

- `api.get(path)`, `api.post(path, { json })`, `put`, `patch`, `delete`, or
  `api.request(method, path, options)`.
- `headers` adds request headers.
- Each client keeps its own cookies, like a browser: cookies a response sets
  are sent with the next request. Use two clients for two people.
- A method the route doesn't export answers 405, as in Next.js.
- `createApiClient({ appDirs: ["app", "tests/fixtures/app"] })` also serves
  test-only routes. The app itself never serves `tests/fixtures`.

Handlers run in the test process, not in a Next.js server. That keeps tests
fast and lets them see the outbox. It has two consequences for app code:

- **Route handlers don't call `connection()`, `cookies()` or `headers()`**
  from Next.js. Those only work inside the Next.js server. Read the
  `request` argument instead (`request.headers`, `request.cookies` on a
  `NextRequest`). `withErrorHandling` reads the request first, which also
  keeps Next.js from prerendering a GET handler at build time.
- **Auth and permission checks live in the handlers**, in wrappers such as
  `withErrorHandling` (ticket 10 adds them), not in Next.js middleware
  (`proxy.ts`), so API tests exercise them.

### Factories

From `tests/support`:

| Factory | Creates |
| ------- | ------- |
| `createUser(options?)` | A user with a unique email and the USER role. |
| `createVerifiedUser(options?)` | The same, with the email verified. |
| `createAdmin(options?)` | A verified user with the USER and ADMIN roles. |

Options: `email`, `name`, `password`, `verified`, `roles`.

`signedIn(user)` creates a real session row and returns the headers that
sign that user in (the session `cookie` and the matching `x-csrf-token`):
`api.post(path, { headers: await signedIn(user) })`. To test sign-in itself,
create the user with a `password` and post to `/api/v1/auth/login`; the
client keeps the cookie like a browser.

### Email

```ts
expect(outbox.to("ana@example.test")).toEqual([
  expect.objectContaining({ template: "welcome" }),
]);
```

`outbox.sent` lists every message, `outbox.to(address)` the messages for one
address. Each message is what the app handed to the email port:
`{ to, template, data, idempotencyKey }`. The outbox is emptied before each
test.

### Time

Code that depends on time takes `now` as an argument:

```ts
// src/server/rsvp/deadline.ts
export const isClosed = (deadline: Date, now: Date) => now >= deadline;
```

- **Route handlers** read the time once, `const now = new Date()`, and pass
  it down. ESLint rejects `new Date()` and `Date.now()` anywhere in `src/`.
- **Unit tests** pass any instant: `isClosed(deadline, new Date("2027-05-01T17:00:00Z"))`.
- **API tests** use the real clock and arrange data relative to it, for
  example an event whose deadline was an hour ago. When a test needs a
  record from the past, the factory for it takes the timestamp.
- Columns the database fills (`created_at`, `updated_at`) use PostgreSQL's
  `now()`.

## How the test database works

```
vitest run
 └─ global setup (once)       create rsvps_test_<run>_template, migrate, seed roles
     ├─ test file A            clone the template → its own database
     │   ├─ before each test   empty every table except role; empty the outbox
     │   └─ after the file     drop its database
     ├─ test file B (in parallel, another database)
     └─ teardown               drop every database this run created
```

- **Files run in parallel**, one database each, so they never see each
  other's data. Tests inside a file run one after another.
- **Data is really committed**, so tests can check what concurrent requests
  do (for example two RSVPs for one household at the same time). There is no
  transaction rollback between tests; tables are emptied instead.
- **Reference data the seed creates stays** between tests. When a migration
  adds another seeded table, add it to `REFERENCE_TABLES` in
  [`tests/support/test-database.ts`](../tests/support/test-database.ts).
- Databases left by a crashed run are dropped by the next run once they are
  two hours old.
- To test requests that race, send them together with `Promise.all` in
  one test, as the example test does. Don't use `test.concurrent` for tests
  that touch the database: they would empty each other's tables.

### Setting it up

The API tests need PostgreSQL and a login with the `CREATEDB` permission.
The local setup in [database.md](database.md) creates one (`rsvp_dev`).

The tests read, in order: `TEST_DATABASE_URL`, then `DATABASE_URL`, each
from the environment, then `.env.test.local`, then `.env.local`. Only the
server and login are used; the database the URL names is never touched.

For safety the server must be on this machine (`localhost`, `127.0.0.1` or
`::1`). Set `TEST_DATABASE_ALLOW_REMOTE=1` to use another server, never a
shared or production one.

## Troubleshooting

| Message | Fix |
| ------- | --- |
| `The API tests need PostgreSQL` | Set `DATABASE_URL` in `.env.local` (see [database.md](database.md)). |
| `permission denied to create database` | `alter role rsvp_dev createdb;` as the postgres superuser. |
| `No route file under app matches /api/...` | The path has no `route.ts`. Check the folder names. |
| Tests time out at start | PostgreSQL isn't running. On Windows: `Start-Service postgresql-x64-18`. |

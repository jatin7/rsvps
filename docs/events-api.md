# Events API

Ticket 15 (RSVP-24). All endpoints need a signed-in, verified user, and the
CSRF header on changes (see [auth](auth.md)). Errors use the standard
envelope. Rules are in `src/lib/event-schemas.ts`, shared with the event form
(ticket 16).

| Endpoint | Does | Answers |
|---|---|---|
| `POST /api/v1/events` | Creates a draft | 201 + `Location`; 422 per field |
| `GET /api/v1/events` | Your own events, last changed first. `?status=`, `?limit=` (1-100, default 50), `?offset=` | 200 |
| `GET /api/v1/events/:id` | One event | 200; 404 |
| `PATCH /api/v1/events/:id` | Changes the fields you send; `null` clears an optional one | 200; 404; 422 |
| `DELETE /api/v1/events/:id` | Soft delete, audited | 204; 404 |

## Fields

`title` (required, 1-200 characters), `startsAt`, `endsAt`, `rsvpDeadline`
(ISO 8601 with an offset, e.g. `2027-06-01T18:00:00-05:00`; stored and
returned as UTC), `timeZone` (IANA name), `location` (up to 300),
`maxGuestsPerRsvp` (1-1000), `themeColor` (`#RRGGBB`). Descriptions and the
flyer arrive with tickets 17 and 18; publishing and cancelling with ticket 19.

- **Drafts:** only the title is required. Start and time zone become required
  when the event is published (ticket 19), and a published event can't have
  them cleared.
- **Dates:** the end can't be before the start; the RSVP deadline can't be
  after the start. On `PATCH` these are checked against what is already saved.
- **Unknown fields are refused** (422), so `status`, `ownerUserId` and
  `publicInviteToken` can't be set here.
- **Validation errors:** `422` with `fields`, e.g.
  `{"error":{"code":"validation","fields":{"timeZone":["Choose a time zone, like America/Chicago."]}}}`.

## Who can reach an event

The owner, and an ADMIN ([ADR-003](adr/003-manager-scope.md)). Everyone else
gets **404**, identical to an event that doesn't exist; assigned MANAGERs
arrive in ticket 42. The list shows only your own events, admins included.
Edits and deletes by an admin are audited with `asAdmin: true`.

## Deleting

`DELETE` sets `deleted_at` ([ADR-008](adr/008-event-deletion.md)). The event
leaves lists, answers 404 on every endpoint, and its invite link stops
working: code that resolves a link must use `findActiveEventByToken`
(`src/server/events/scope.ts`). Deleting twice answers 404.

## Audit and limits

`event.created`, `event.updated` (field names only, never values) and
`event.deleted`, each written in the same transaction as the change. A user
may create 30 events an hour (429 with `Retry-After`; see
[rate-limiting](rate-limiting.md)).

## Description (ticket 17)

Events have a rich-text description: `descriptionHtml` (what is shown) and
`descriptionJson` (the editor's own document, so it reopens the same way).
Send both together, or neither; send both as `null` to clear them.

**The server sanitizes on every save** (`src/server/events/sanitize.ts`),
whatever the browser sent. The allowlist is `p br h2 h3 strong em ul ol li a`.
Links keep only `href` (http, https or mailto; anything else, including
`javascript:` hidden with tabs, newlines or entities, turns the link into plain
text) and always get `rel="noopener noreferrer nofollow"`. No `style`, `class`,
`id`, `on*` or `data-*` attribute survives. `script` and `style` are removed
with their contents; every other element (`iframe`, `svg`, `img`, `form`, `h1`,
`div` ...) is removed and its text kept. The editor document is cleaned the same
way: unknown nodes, marks and attributes are dropped, links with a bad address
lose the link, and nesting is capped.

- **Only stored HTML is rendered**, through `EventDescription`
  (`src/components/events/event-description.tsx`), the one component for the
  host's screens and the public invite page (ticket 27), so both look the same.
- **Limits:** 10,000 characters of text (markup not counted), 40,000 characters
  of stored HTML. Over the limit is a 422 on `descriptionHtml`. The server
  won't even look at more than 100,000 characters of HTML or 200,000 of JSON.
- **Empty is none:** a description with no words is stored as `null`.
- Tests: `tests/unit/sanitize.test.ts` (about 50 hostile payloads, each also
  checked to be stable when sanitized again), `tests/api/event-description.test.ts`.

## Editor

`src/components/events/description-editor.tsx`, TipTap (ADR-014): bold, italic,
two heading levels, bulleted and numbered lists, links. It can't produce
anything else. It is keyboard accessible: the toolbar is one tab stop with
arrow keys, Home and End to move along it; pressed state is announced; **Tab
never indents a list** (that would trap keyboard users), indent with
Ctrl/Cmd+] and outdent with Ctrl/Cmd+[. The link panel refuses addresses other
than web or email. It loads in the browser only (it builds ids with
`Math.random`, which a prerendered page can't contain).

## Flyer (ticket 18)

One image per event. Storage is the server's disk behind an interface
([ADR-017](adr/017-flyer-storage.md)); the event row holds only a random key,
and the API shows only `flyerUrl` (`/api/v1/events/:id/flyer?v=<version>`, or
`null`), never the key.

| Request                                | Does                                                    |
| -------------------------------------- | ------------------------------------------------------- |
| `PUT /api/v1/events/:id/flyer`         | Upload or replace. `multipart/form-data`, field `flyer`. |
| `GET /api/v1/events/:id/flyer`         | The image, for the owner or an admin. 404 if none.      |
| `DELETE /api/v1/events/:id/flyer`      | Remove. 204, also when there was none.                  |

Owner or admin only; anyone else gets 404. 30 uploads an hour per user.
Guests will get the image through the published invite page (ticket 27), not
through these routes.

**What the server checks** (`src/server/events/flyer.ts`; the browser checks the
same things first, but only for speed):

- the first bytes must be a JPEG, PNG or WebP, whatever the file is called:
  SVG, GIF, PDF, executables and text are refused;
- the file's name and declared type must agree with its bytes (a JPEG called
  `.png` is refused: "isn't what its name says");
- at most 5 MB (`413`, and the body is never read past the limit, even if the
  client lies about its size) and at most 4000 pixels on a side; no
  animations; anything that doesn't decode is refused.

Every refusal is a `422` (`413` for size) with the message under
`fields.flyer`, and nothing is stored.

**What is kept** is a new copy: rotated upright if the camera said so, then
re-encoded with no metadata at all (EXIF, GPS, comments, colour profiles).
It is stored at `flyers/<128 random bits>.<jpg|png|webp>`. The uploaded name
is only used for the comparison above and is never stored. A replacement gets a
new key, and the old file is deleted afterwards; a failed upload leaves the
current flyer alone.

Responses for the image carry `X-Content-Type-Options: nosniff`, a
`Content-Security-Policy` of `default-src 'none'; sandbox`, an `ETag`, and
`Cache-Control: private, no-cache`.

On the form, a chosen image previews at once from the host's own computer and
is uploaded when the event is saved. If the upload then fails, the event is
still saved and the reason shows under the flyer.

## Publish, cancel and finish (ticket 19)

An event moves one way: **DRAFT → PUBLISHED → CANCELLED**, and a published
event that has ended reads as **COMPLETED**. Nothing moves back. The rules live
in `src/server/events/lifecycle.ts`, and every later feature (the invite page,
RSVPs, reminders) asks that file instead of checking `status` itself.

| Request                           | Does                                               |
| --------------------------------- | -------------------------------------------------- |
| `POST /api/v1/events/:id/publish` | Draft → PUBLISHED, and the invite link is created. |
| `POST /api/v1/events/:id/cancel`  | PUBLISHED → CANCELLED.                             |

Both are for the owner or an admin (others get 404), need the CSRF token, are
audited (`event.published`, `event.cancelled`) and return the event.

**Publishing** needs a title, a time zone and a start time that hasn't passed.
If anything is missing the answer is `422` with every problem at once under
`error.fields` (`title`, `startsAt`, `timeZone`), and nothing changes. A
published event gets `publicInviteToken`: 192 random bits from the operating
system's secure generator, shown as 32 URL-safe characters. It holds no event
id, owner, date or title, so it can't be guessed or counted up to, and it is
made once: it never changes while the event lives. The event now also shows
`inviteUrl` (`<APP_URL>/i/<token>`, ADR-007), `null` for a draft.

**Cancelling** keeps the link working so the invite page can say "cancelled"
(ticket 27); it does not delete anything. `cancelledAt` is set.

**Wrong moves** are `409 conflict` with a message that says why ("It is still a
draft", "It is already published", "It has been cancelled", "It is over"). Two
requests at once can't both win: the change only applies to the status it
expects.

**Finished events** are worked out when read, not stored: a published event is
COMPLETED once its end time has passed, or four hours after its start when it
has no end time. So nothing has to run at the right moment, and moving the end
time takes effect at once. The `status` in every response, and the `?status=`
filter on the list, use this reading.

**For the features that come next** (all in `lifecycle.ts`, pure functions):

- `acceptsResponses(event, now)` / `assertAcceptsResponses(event, now)`: RSVPs
  and invitations (tickets 27, 28). Only a live published event takes them; the
  assert throws the 409 with the right message.
- `allowsReminders(event, now)`: the reminder job (ticket 38) must call this
  just before each send, not only when it schedules, so a reminder queued
  before a cancellation sends nothing.

## My events and the event page (ticket 20)

- `/events` lists the signed-in user's own events (never anyone else's, not
  even for an admin), soonest first: what is still ahead, then past events
  newest first, then drafts with no start time. `?status=` filters; the filter
  is plain links so it works without scripts, can be bookmarked and marks the
  current one with `aria-current`. The API has the same order as
  `GET /api/v1/events?sort=start` (the default stays `updated`).
- `/events/:id` is the host's page for one event: the facts, the flyer, the
  description, a status badge (always a word, never colour alone) and the
  actions. Someone else's event, or one that doesn't exist, shows the
  "Page not found" screen and nothing about the event (the API answers 404; the
  page's own HTTP status can be 200 because the page streams in after the
  signed-in shell has started).
- **Publish** shows what is missing when the answer is 422. **Cancel** and
  **Delete** ask first in a dialog (Escape or "Keep event" changes nothing).
  **Copy invite link** copies to the clipboard and says so in a toast, which
  sits in a live region so screen readers announce it; if the browser refuses
  the clipboard, the link (always shown in a read-only field) is selected and
  the toast says to copy it by hand.
- Delete is the soft delete from ticket 15: the event leaves the list and its
  link stops working at once (ADR-008).
- Links to the dashboard (33) and invitations (25) come when those exist.

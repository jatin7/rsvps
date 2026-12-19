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

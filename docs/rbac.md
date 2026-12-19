# Roles, ownership and audit

Ticket 13 (RSVP-22). Every protected action is authorized **on the server**,
by role and by ownership. Hiding a link is cosmetic.

## Who may do what

Roles are `ADMIN`, `MANAGER` and `USER` (table `role`, assigned in
`user_role`). Everyone has `USER`; `MANAGER` and `ADMIN` are added by an
admin. Roles are read from the database **on every request**
(`userForSession`), so demoting or disabling someone applies on their next
request, not at their next sign-in.

| Helper (`src/server/auth/guard.ts`) | Use | Refusal |
|---|---|---|
| `withUser(handler)` | any signed-in, verified user | 401 not signed in; 403 no CSRF token on a change; 403 `email_not_verified` |
| `withRole(["MANAGER","ADMIN"], handler)` | only these roles | as above, then 403 `forbidden` |
| `withAdmin(handler)` | `ADMIN` only | as above |
| `requireRole(user, ...roles)` | the same check inside a handler | 403 |
| `requireOwner(user, resource)` | the resource belongs to the caller | **404** |

Order of answers: **401, then 403, then (for resources) 404**. An anonymous
caller learns nothing about what an endpoint needs.

## Ownership is separate from role

Load the resource, then `const event = requireOwner(user, row)`. If `row` is
missing or someone else's it throws the same 404 (`Not found.`), so a user
can't tell "doesn't exist" from "not yours" and existence isn't leaked. A
`USER` never sees another user's events, families or guest lists, and neither
does an `ADMIN` unless the code asks for it with `{ alsoAllow: ["ADMIN"] }`,
for a specific reason. Ticket 42 extends this for event collaborators.

Always put the ownership condition in the query too where you can
(`where id = ? and owner_id = ?`); `requireOwner` is the backstop that makes
forgetting it fail closed.

## Admin routes

- `/api/v1/admin/*` is ADMIN only, **including paths that don't exist**: a
  catch-all (`app/api/v1/admin/[...path]`) runs the guard first. New admin
  endpoints sit in their own folder wrapped in `withAdmin`.
- The `(admin)` pages (`app/(admin)/layout.tsx`) re-read the session and roles
  on each request: anonymous visitors go to `/login`, everyone else without
  `ADMIN` gets a 404 page.
- Built so far: `GET /api/v1/admin/users/:id` and
  `PUT /api/v1/admin/users/:id/roles` (replace a user's roles). The full user
  management screens are ticket 40.

## Audit

`audit(tx, actor, action, { type, id }, metadata, ip)` in
`src/server/db/audit.ts`. Pass the transaction that makes the change, so the
change and its record commit together. `audit_log` is append-only (a trigger
refuses updates and deletes). Keep metadata to IDs and flags: no secrets, no
personal data.

Recorded now: `user.roles_changed` (`from`, `to`; not written when nothing
changed), plus the sign-in, sign-out, password and verification events from
tickets 09 to 11. Admin tools added later must audit each action.

Two guard rails on role changes: everyone keeps `USER`, and an admin can't
remove their **own** `ADMIN` role (409), so the system can't be left without
one by accident. (A second admin can still demote them.)

## Tests

`tests/api/rbac.test.ts` runs the role × endpoint matrix and the role × owner
matrix at the HTTP seam (anonymous, unverified, user, manager, admin), using
test-only stand-ins under `tests/fixtures/app/api/test/` until the real
resources exist. When you add a protected resource, add it to the matrix.

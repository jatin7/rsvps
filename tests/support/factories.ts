// Test data, written straight to the test database through the app's ORM.
// Factories set up the "given"; tests then act and assert through the API.
import { randomBytes } from "node:crypto";
import { inArray } from "drizzle-orm";
import { CSRF_HEADER, csrfTokenFor } from "@/server/auth/csrf-token";
import { hashPassword } from "@/server/auth/password";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { events, roles, userRoles, users } from "@/server/db/schema";

type RoleName = (typeof roles.$inferSelect)["name"];

export interface UserOptions {
  email?: string;
  name?: string;
  /** Email verified. Default false. */
  verified?: boolean;
  /** Sets a password (Argon2id-hashed) so the user can sign in. Default none. */
  password?: string;
  /** Default ["USER"], as for a new signup. */
  roles?: RoleName[];
}

let sequence = 0;

/** A user with a unique email (unless one is given). */
export async function createUser(options: UserOptions = {}) {
  sequence += 1;
  const email =
    options.email ??
    `user${sequence}-${randomBytes(3).toString("hex")}@example.test`;
  const roleNames = options.roles ?? ["USER"];

  return db().transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email,
        name: options.name ?? `Test User ${sequence}`,
        emailVerifiedAt: options.verified ? new Date() : null,
        passwordHash: options.password
          ? await hashPassword(options.password)
          : null,
      })
      .returning();
    if (roleNames.length > 0) {
      const roleRows = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(inArray(roles.name, roleNames));
      await tx
        .insert(userRoles)
        .values(
          roleRows.map((role) => ({ userId: user!.id, roleId: role.id })),
        );
    }
    return { ...user!, roles: roleNames };
  });
}

export function createVerifiedUser(options: UserOptions = {}) {
  return createUser({ ...options, verified: true });
}

export function createAdmin(options: UserOptions = {}) {
  return createUser({ verified: true, roles: ["USER", "ADMIN"], ...options });
}

// A signed-in session cookie factory arrives with login (ticket 10). It will
// sign in through the API, so the cookie is the one the app really issues.

/**
 * Headers that sign this user in, from a real session row: the session
 * `cookie` and the matching `x-csrf-token`. Pass them as `headers`:
 * `api.get("/api/v1/me", { headers: await signedIn(user) })`. To test the
 * login endpoint itself, give the user a `password` and post to it instead.
 */
export async function signedIn(user: { id: string }) {
  const { id, token } = await createSession(db(), user.id, new Date());
  return {
    cookie: `${SESSION_COOKIE}=${token}`,
    [CSRF_HEADER]: csrfTokenFor(id),
  };
}

/**
 * An event in the database, owned by `ownerUserId` (a user is created when
 * none is given). Starts in a week, in Chicago, as a draft.
 */
export async function createEvent(
  options: Partial<typeof events.$inferInsert> = {},
) {
  const ownerUserId = options.ownerUserId ?? (await createVerifiedUser()).id;
  const [event] = await db()
    .insert(events)
    .values({
      title: "Backyard party",
      startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      timeZone: "America/Chicago",
      ...options,
      ownerUserId,
    })
    .returning();
  return event!;
}

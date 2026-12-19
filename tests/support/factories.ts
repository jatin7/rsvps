// Test data, written straight to the test database through the app's ORM.
// Factories set up the "given"; tests then act and assert through the API.
import { randomBytes } from "node:crypto";
import { inArray } from "drizzle-orm";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { roles, userRoles, users } from "@/server/db/schema";

type RoleName = (typeof roles.$inferSelect)["name"];

export interface UserOptions {
  email?: string;
  name?: string;
  /** Email verified. Default false. */
  verified?: boolean;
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
 * A `cookie` header that signs this user in, from a real session row. Pass it
 * as `headers` on a request: `api.get("/api/v1/me", { headers: await signedIn(user) })`.
 * (Ticket 10 adds sign-in through the API itself.)
 */
export async function signedIn(user: { id: string }) {
  const { token } = await createSession(db(), user.id, new Date());
  return { cookie: `${SESSION_COOKIE}=${token}` };
}

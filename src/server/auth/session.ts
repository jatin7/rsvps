// Server-side sessions (ADR-011, amended). The cookie holds a random token;
// the database keeps its SHA-256 and the expiry, so ending a session, or
// disabling a user, takes effect on the next request. Sign-in (ticket 10)
// calls createSession(); every protected endpoint goes through withUser().
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { roles, sessions, userRoles, users } from "@/server/db/schema";
import { hashToken, newToken } from "./tokens";

export const SESSION_COOKIE = "rsvp_session";
/** Absolute limit: a session ends this long after sign-in, whatever happens. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Idle limit: a session unused for this long ends. */
export const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
/** Activity is recorded at most this often, to spare the database. */
const TOUCH_AFTER_MS = 5 * 60 * 1000;

export type RoleName = (typeof roles.$inferSelect)["name"];

export interface AuthUser {
  /** The session this request belongs to. */
  sessionId: string;
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: Date | null;
  /** Read from the database on every request, so a change applies at once. */
  roles: RoleName[];
}

export async function createSession(
  database: Pick<Database, "insert">,
  userId: string,
  now: Date,
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const [row] = await database
    .insert(sessions)
    .values({ userId, tokenHash: hashToken(token), expiresAt })
    .returning({ id: sessions.id });
  return { id: row!.id, token, expiresAt };
}

/** The Set-Cookie value that signs a browser in. */
export function sessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean,
): string {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    `Expires=${expiresAt.toUTCString()}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

/**
 * The signed-in user for a session token, or null: an unknown, ended, expired
 * or idle session, or a disabled user. Every call re-reads the user's status,
 * so disabling a user ends their sessions on their next request.
 */
export async function userForSession(
  database: Pick<Database, "select" | "update">,
  token: string,
  now: Date,
): Promise<AuthUser | null> {
  const [row] = await database
    .select({
      sessionId: sessions.id,
      lastActiveAt: sessions.updatedAt,
      id: users.id,
      name: users.name,
      email: users.email,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        gt(sessions.updatedAt, new Date(now.getTime() - SESSION_IDLE_MS)),
        eq(users.status, "ACTIVE"),
      ),
    )
    .limit(1);
  if (!row) return null;

  if (now.getTime() - row.lastActiveAt.getTime() > TOUCH_AFTER_MS) {
    await database
      .update(sessions)
      .set({ updatedAt: now })
      .where(eq(sessions.id, row.sessionId));
  }
  const { lastActiveAt: _unused, ...user } = row;
  void _unused;
  const roleRows = await database
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, user.id));
  return { ...user, roles: roleRows.map((r) => r.name) };
}

/** The signed-in user for this request, or null (see userForSession). */
export async function currentUser(
  database: Pick<Database, "select" | "update">,
  request: Request,
  now: Date,
): Promise<AuthUser | null> {
  const token = readCookie(request, SESSION_COOKIE);
  return token ? userForSession(database, token, now) : null;
}

/** Ends the session behind this request's cookie, if any. */
export async function endSession(
  database: Pick<Database, "update">,
  request: Request,
  now: Date,
): Promise<void> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return;
  await database
    .update(sessions)
    .set({ revokedAt: now })
    .where(
      and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt)),
    );
}

/** Ends every session of a user: for password changes and disabling. */
export async function endAllSessions(
  database: Pick<Database, "update">,
  userId: string,
  now: Date,
): Promise<void> {
  await database
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

/** The Set-Cookie value that signs a browser out. */
export function clearedSessionCookie(secure: boolean): string {
  return [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

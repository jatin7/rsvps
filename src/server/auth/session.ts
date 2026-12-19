// Server-side sessions (ADR-011, amended). The cookie holds a random token;
// the database keeps its SHA-256 and the expiry, so ending a session, or
// disabling a user, takes effect on the next request. Sign-in (ticket 10)
// calls createSession(); every protected endpoint goes through withUser().
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import { hashToken, newToken } from "./tokens";

export const SESSION_COOKIE = "rsvp_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: Date | null;
}

export async function createSession(
  database: Pick<Database, "insert">,
  userId: string,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await database
    .insert(sessions)
    .values({ userId, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt };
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

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

/**
 * The signed-in user for this request, or null: no cookie, an unknown,
 * expired or ended session, or a disabled user.
 */
export async function currentUser(
  database: Pick<Database, "select">,
  request: Request,
  now: Date,
): Promise<AuthUser | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const [row] = await database
    .select({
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
        eq(users.status, "ACTIVE"),
      ),
    )
    .limit(1);
  return row ?? null;
}

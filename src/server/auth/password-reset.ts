// Password reset (ticket 11).
//
// Anti-enumeration: a request answers the same for registered and
// unregistered addresses; only the inbox differs. The link carries a
// single-use token that expires after 30 minutes and is stored only as a
// hash. Confirming sets the new password, ends every session of the user and
// is audited.
import { sql } from "drizzle-orm";
import { recordAudit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { sendInBackground } from "@/server/email/background";
import { env } from "@/server/env";
import { hashPassword } from "./password";
import { endAllSessions } from "./session";
import { consumeToken, issueToken } from "./tokens";

export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

/** The body every reset request answers with, whatever the account state. */
export const RESET_REQUESTED_RESPONSE = { status: "reset_requested" } as const;

function resetUrl(token: string): string {
  const url = new URL("/reset-password", env().APP_URL);
  url.searchParams.set("token", token);
  return url.toString();
}

/** Emails a reset link to an active account. Silent for any other address. */
export async function requestPasswordReset(
  email: string,
  { now, ip }: { now: Date; ip?: string },
): Promise<void> {
  const [user] = await db()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);
  if (!user || user.status !== "ACTIVE") return;

  // A new request ends the older link: only the newest one works.
  const { token, tokenHash } = await db().transaction(async (tx) => {
    const issued = await issueToken(tx, {
      userId: user.id,
      purpose: "PASSWORD_RESET",
      ttlMs: PASSWORD_RESET_TTL_MS,
      now,
    });
    await recordAudit(tx, {
      actorUserId: user.id,
      action: "user.password_reset_requested",
      targetType: "user",
      targetId: user.id,
      ip,
    });
    return issued;
  });
  sendInBackground({
    to: user.email,
    template: "password-reset",
    data: { name: user.name, resetUrl: resetUrl(token) },
    idempotencyKey: `password-reset:${user.id}:${tokenHash.slice(0, 16)}`,
  });
}

/**
 * True if the token was valid: the password is now `newPassword` and every
 * session of the user has ended. Resetting through the emailed link also
 * proves the address, so an unverified email counts as verified.
 */
export async function confirmPasswordReset(
  { token, newPassword }: { token: string; newPassword: string },
  { now, ip }: { now: Date; ip?: string },
): Promise<boolean> {
  const passwordHash = await hashPassword(newPassword);
  return db().transaction(async (tx) => {
    const spent = await consumeToken(tx, token, "PASSWORD_RESET", now);
    if (!spent) return false;
    const [updated] = await tx
      .update(users)
      .set({
        passwordHash,
        emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, ${now.toISOString()}::timestamptz)`,
      })
      .where(sql`${users.id} = ${spent.userId} and ${users.status} = 'ACTIVE'`)
      .returning({ id: users.id });
    // A disabled account can't be reset: the token is still spent.
    if (!updated) return false;
    await endAllSessions(tx, spent.userId, now);
    await recordAudit(tx, {
      actorUserId: spent.userId,
      action: "user.password_reset",
      targetType: "user",
      targetId: spent.userId,
      ip,
    });
    return true;
  });
}

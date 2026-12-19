// Signup and email verification (ticket 09).
//
// Anti-enumeration: signing up with an address that already has an account
// answers exactly as a new signup does (same status, same body, similar
// time). The difference reaches only the inbox: a new address gets a
// confirmation link, an existing one gets "you already have an account".
import { eq, sql } from "drizzle-orm";
import type { SignupInput } from "@/lib/auth-schemas";
import { recordAudit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { isUniqueViolation } from "@/server/db/errors";
import { roles, userRoles, users } from "@/server/db/schema";
import { emailPort } from "@/server/email";
import { env } from "@/server/env";
import { hashPassword } from "./password";
import { consumeToken, EMAIL_VERIFY_TTL_MS, issueToken } from "./tokens";

const EMAIL_UNIQUE_INDEX = "app_user_email_lower_key";

/** The body every signup and resend request answers with, whatever the account state. */
export const CHECK_EMAIL_RESPONSE = { status: "check_your_email" } as const;

function verifyUrl(token: string): string {
  const url = new URL("/verify-email", env().APP_URL);
  url.searchParams.set("token", token);
  return url.toString();
}

async function sendVerification(
  user: { id: string; name: string; email: string },
  token: string,
  tokenHash: string,
) {
  await emailPort().send({
    to: user.email,
    template: "verify-email",
    data: { name: user.name, verifyUrl: verifyUrl(token) },
    idempotencyKey: `verify-email:${user.id}:${tokenHash.slice(0, 16)}`,
  });
}

/**
 * Creates the account (or notices it exists) and sends the matching email.
 * Never reveals which happened to the caller.
 */
export async function signUp(
  input: SignupInput,
  { now, ip }: { now: Date; ip?: string },
): Promise<void> {
  // Hash first, in every case, so the time taken doesn't depend on whether
  // the address is already registered.
  const passwordHash = await hashPassword(input.password);

  try {
    const created = await db().transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ name: input.name, email: input.email, passwordHash })
        .returning({ id: users.id, name: users.name, email: users.email });
      const [userRole] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, "USER"));
      if (!userRole)
        throw new Error('The "USER" role is missing: run db:seed.');
      await tx
        .insert(userRoles)
        .values({ userId: user!.id, roleId: userRole.id });
      const { token, tokenHash } = await issueToken(tx, {
        userId: user!.id,
        purpose: "EMAIL_VERIFY",
        ttlMs: EMAIL_VERIFY_TTL_MS,
        now,
      });
      await recordAudit(tx, {
        actorUserId: user!.id,
        action: "user.signed_up",
        targetType: "user",
        targetId: user!.id,
        ip,
      });
      return { user: user!, token, tokenHash };
    });
    await sendVerification(created.user, created.token, created.tokenHash);
  } catch (error) {
    if (!isUniqueViolation(error, EMAIL_UNIQUE_INDEX)) throw error;
    await notifyAlreadyRegistered(input.email, now);
  }
}

async function notifyAlreadyRegistered(email: string, now: Date) {
  const [existing] = await db()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);
  if (!existing || existing.status !== "ACTIVE") return;
  await emailPort().send({
    to: existing.email,
    template: "already-registered",
    data: { name: existing.name, appUrl: env().APP_URL },
    // At most one such email per day, however often the form is submitted.
    idempotencyKey: `already-registered:${existing.id}:${now.toISOString().slice(0, 10)}`,
  });
}

/** Sends a fresh link to an unverified account. Silent for any other address. */
export async function resendVerification(
  email: string,
  { now }: { now: Date },
): Promise<void> {
  const [user] = await db()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);
  if (!user || user.status !== "ACTIVE" || user.emailVerifiedAt) return;

  const { token, tokenHash } = await issueToken(db(), {
    userId: user.id,
    purpose: "EMAIL_VERIFY",
    ttlMs: EMAIL_VERIFY_TTL_MS,
    now,
  });
  await sendVerification(user, token, tokenHash);
}

/** True if the token was valid: the user's email is now verified. */
export async function verifyEmail(
  token: string,
  { now, ip }: { now: Date; ip?: string },
): Promise<boolean> {
  return db().transaction(async (tx) => {
    const spent = await consumeToken(tx, token, "EMAIL_VERIFY", now);
    if (!spent) return false;
    await tx
      .update(users)
      .set({ emailVerifiedAt: now })
      .where(
        sql`${users.id} = ${spent.userId} and ${users.emailVerifiedAt} is null`,
      );
    await recordAudit(tx, {
      actorUserId: spent.userId,
      action: "user.email_verified",
      targetType: "user",
      targetId: spent.userId,
      ip,
    });
    return true;
  });
}

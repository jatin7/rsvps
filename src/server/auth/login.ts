// Sign-in (ticket 10). Every failure looks the same to the caller: unknown
// email, wrong password and a disabled account all answer "Invalid email or
// password" after a password hash is checked, so neither the answer nor the
// time tells them apart.
import { sql } from "drizzle-orm";
import { recordAudit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "./password";
import {
  clearLoginFailures,
  lockoutSecondsLeft,
  recordLoginFailure,
} from "@/server/rate-limit/login-lockout";
import { enforce, tooManyRequests } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";
import { createSession, endSession } from "./session";

// Checked when there is no real hash to check, to spend the same time.
let decoy: Promise<string> | undefined;
const decoyHash = () => (decoy ??= hashPassword("decoy password, never valid"));

export interface LoginResult {
  session: { id: string; token: string; expiresAt: Date };
  user: { id: string; name: string; email: string; emailVerified: boolean };
}

/** Signs in, or returns null for any failure. `previous` is ended (the id is rotated). */
export async function logIn(
  { email, password }: { email: string; password: string },
  {
    request,
    now,
    ip,
    limitIp,
  }: { request: Request; now: Date; ip?: string; limitIp?: string },
): Promise<LoginResult | null> {
  // Throttled before any password is checked. The lockout is keyed on the
  // typed email whether or not it has an account, so it reveals nothing.
  await enforce(RULES.login, limitIp, now);
  const wait = await lockoutSecondsLeft(email, now);
  if (wait > 0) throw tooManyRequests("login-failed.account", wait);

  const [user] = await db()
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);

  const passwordOk = await verifyPassword(
    user?.passwordHash ?? (await decoyHash()),
    password,
  );
  if (!user || !user.passwordHash || !passwordOk || user.status !== "ACTIVE") {
    await recordLoginFailure(email, now);
    await recordAudit(db(), {
      actorUserId: user?.id ?? null,
      action: "auth.login_failed",
      targetType: user ? "user" : undefined,
      targetId: user?.id,
      // Only the reason class, never the address or the password.
      metadata: user
        ? { reason: user.status !== "ACTIVE" ? "disabled" : "bad_password" }
        : { reason: "unknown_email" },
      ip,
    });
    return null;
  }

  await clearLoginFailures(email);
  const session = await db().transaction(async (tx) => {
    // Rotation: whatever session the browser presented ends, and a new
    // token is issued, so a token planted before sign-in is worthless.
    await endSession(tx, request, now);
    const created = await createSession(tx, user.id, now);
    await recordAudit(tx, {
      actorUserId: user.id,
      action: "auth.login",
      targetType: "user",
      targetId: user.id,
      ip,
    });
    return created;
  });

  return {
    session,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerifiedAt !== null,
    },
  };
}

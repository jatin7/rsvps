// Sign-in (ticket 10). Every failure looks the same to the caller: unknown
// email, wrong password and a disabled account all answer "Invalid email or
// password" after a password hash is checked, so neither the answer nor the
// time tells them apart.
import { sql } from "drizzle-orm";
import { recordAudit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "./password";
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
  { request, now, ip }: { request: Request; now: Date; ip?: string },
): Promise<LoginResult | null> {
  const [user] = await db()
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);

  const passwordOk = await verifyPassword(
    user?.passwordHash ?? (await decoyHash()),
    password,
  );
  if (!user || !user.passwordHash || !passwordOk || user.status !== "ACTIVE") {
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

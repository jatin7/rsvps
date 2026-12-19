// Ticket 06: the identity tables, straight against the migrated database.
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { recordAudit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import {
  auditLog,
  authTokens,
  roles,
  sessions,
  users,
} from "@/server/db/schema";
import { createUser } from "../support";

const hash = (token: string) =>
  createHash("sha256").update(token).digest("base64url");
const inOneHour = () => new Date(Date.now() + 60 * 60 * 1000);

describe("identity schema", () => {
  it("seeds the three roles", async () => {
    const rows = await db().select({ name: roles.name }).from(roles);
    expect(rows.map((r) => r.name).sort()).toEqual([
      "ADMIN",
      "MANAGER",
      "USER",
    ]);
  });

  it("gives a user no password and no MFA until they are set", async () => {
    const user = await createUser();
    const [row] = await db().select().from(users).where(eq(users.id, user.id));
    expect(row).toMatchObject({
      passwordHash: null,
      mfaEnabled: false,
      mfaSecret: null,
    });
  });

  it("ends a user's sessions and tokens when the user is deleted", async () => {
    const user = await createUser();
    await db()
      .insert(sessions)
      .values({
        userId: user.id,
        tokenHash: hash("session"),
        expiresAt: inOneHour(),
      });
    await db()
      .insert(authTokens)
      .values({
        userId: user.id,
        purpose: "EMAIL_VERIFY",
        tokenHash: hash("a"),
        expiresAt: inOneHour(),
      });

    await db().delete(users).where(eq(users.id, user.id));

    expect(await db().select().from(sessions)).toEqual([]);
    expect(await db().select().from(authTokens)).toEqual([]);
  });

  it("stores tokens as hashes, and each hash only once", async () => {
    const user = await createUser();
    const token = randomBytes(32).toString("base64url");
    await db()
      .insert(authTokens)
      .values({
        userId: user.id,
        purpose: "PASSWORD_RESET",
        tokenHash: hash(token),
        expiresAt: inOneHour(),
      });

    const columns = await db().execute<{ column_name: string }>(
      sql`select column_name from information_schema.columns
          where table_name = 'auth_token'`,
    );
    expect(columns.rows.map((c) => c.column_name)).not.toContain("token");

    await expect(
      db()
        .insert(authTokens)
        .values({
          userId: user.id,
          purpose: "PASSWORD_RESET",
          tokenHash: hash(token),
          expiresAt: inOneHour(),
        }),
    ).rejects.toThrow();
  });

  it("rejects an unknown token purpose", async () => {
    const user = await createUser();
    await expect(
      db().execute(
        sql`insert into auth_token (user_id, purpose, token_hash, expires_at)
            values (${user.id}, 'LOGIN', 'x', now())`,
      ),
    ).rejects.toThrow();
  });
});

describe("audit log", () => {
  it("appends rows", async () => {
    const user = await createUser();
    await recordAudit(db(), {
      actorUserId: user.id,
      action: "user.disabled",
      targetType: "user",
      targetId: user.id,
      metadata: { reason: "test" },
    });
    const rows = await db().select().from(auditLog);
    expect(rows).toEqual([
      expect.objectContaining({
        actorUserId: user.id,
        action: "user.disabled",
        metadata: { reason: "test" },
      }),
    ]);
  });

  it("refuses to update or delete a row, even with direct SQL", async () => {
    await recordAudit(db(), { action: "user.created" });

    // Drizzle wraps the PostgreSQL error; the cause carries its code
    // (23001 restrict_violation) and our message.
    const refused = async (statement: ReturnType<typeof sql>) => {
      const error = await db()
        .execute(statement)
        .then(
          () => null,
          (e: { cause?: { code?: string; message?: string } }) => e.cause,
        );
      expect(error).toMatchObject({ code: "23001" });
      expect(error?.message).toMatch(/append-only/);
    };
    await refused(sql`update audit_log set action = 'x'`);
    await refused(sql`delete from audit_log`);

    const rows = await db().select().from(auditLog);
    expect(rows.map((r) => r.action)).toEqual(["user.created"]);
  });

  it("keeps its rows when the acting user is deleted", async () => {
    const user = await createUser();
    await recordAudit(db(), { actorUserId: user.id, action: "user.login" });
    await db().delete(users).where(eq(users.id, user.id));
    expect(await db().select().from(auditLog)).toHaveLength(1);
  });
});

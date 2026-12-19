import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import {
  auditLog,
  authTokens,
  roles,
  userRoles,
  users,
} from "@/server/db/schema";
import { createUser, createApiClient, outbox } from "../support";

const api = createApiClient();
const ORIGIN = "http://localhost:3000";
const post = (path: string, json: unknown) =>
  api.post(path, { json, headers: { origin: ORIGIN } });

const valid = {
  name: "Ana Lima",
  email: "ana@example.test",
  password: "correct horse battery",
};
const CHECK_EMAIL = { status: "check_your_email" };

/** The token in the most recent verification email to `to`. */
function emailedToken(to: string): string {
  const message = outbox.to(to).findLast((m) => m.template === "verify-email");
  const url = new URL((message!.data as { verifyUrl: string }).verifyUrl);
  return url.searchParams.get("token")!;
}

describe("POST /api/v1/auth/signup", () => {
  it("creates an unverified USER with an Argon2id hash, and emails a link", async () => {
    const response = await post("/api/v1/auth/signup", valid);

    expect(response.status).toBe(202);
    expect(response.body).toEqual(CHECK_EMAIL);

    const [user] = await db().select().from(users);
    expect(user).toMatchObject({
      name: "Ana Lima",
      email: "ana@example.test",
      status: "ACTIVE",
      emailVerifiedAt: null,
    });
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user!.passwordHash).not.toContain(valid.password);

    const granted = await db()
      .select({ name: roles.name })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(userRoles.userId, user!.id));
    expect(granted).toEqual([{ name: "USER" }]);

    expect(outbox.to("ana@example.test")).toEqual([
      expect.objectContaining({
        template: "verify-email",
        data: expect.objectContaining({
          name: "Ana Lima",
          verifyUrl: expect.stringMatching(
            /^http:\/\/localhost:3000\/verify-email\?token=[\w-]{40,}$/,
          ),
        }),
      }),
    ]);

    const audit = await db().select().from(auditLog);
    expect(audit).toEqual([
      expect.objectContaining({ action: "user.signed_up", targetId: user!.id }),
    ]);
  });

  it("stores only a hash of the token, and it expires in 24 hours", async () => {
    await post("/api/v1/auth/signup", valid);

    const token = emailedToken(valid.email);
    const [row] = await db().select().from(authTokens);
    expect(row!.tokenHash).not.toBe(token);
    expect(row!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.purpose).toBe("EMAIL_VERIFY");
    expect(row!.usedAt).toBeNull();
    const hours = (row!.expiresAt.getTime() - row!.createdAt.getTime()) / 36e5;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThan(24.1);
  });

  it("normalises the email: trims it and ignores case", async () => {
    await post("/api/v1/auth/signup", {
      ...valid,
      email: "  Ana@Example.TEST ",
    });
    const [user] = await db().select().from(users);
    expect(user!.email).toBe("ana@example.test");
  });

  it("answers an already registered email exactly as a new signup", async () => {
    const existing = await createUser({
      email: "ana@example.test",
      name: "Ana",
    });
    const fresh = await post("/api/v1/auth/signup", {
      ...valid,
      email: "new@example.test",
    });
    const repeat = await post("/api/v1/auth/signup", {
      ...valid,
      email: "ANA@example.test",
      name: "Someone Else",
      password: "another long password",
    });

    expect(repeat.status).toBe(fresh.status);
    expect(repeat.body).toEqual(fresh.body);
    expect([...repeat.headers].map(([k]) => k).sort()).toEqual(
      [...fresh.headers].map(([k]) => k).sort(),
    );

    // Nothing about the existing account changed, and no second one exists.
    const all = await db().select().from(users);
    expect(all).toHaveLength(2);
    const [kept] = await db()
      .select()
      .from(users)
      .where(eq(users.id, existing.id));
    expect(kept).toMatchObject({ name: "Ana", passwordHash: null });

    // The owner is told by email instead.
    expect(outbox.to("ana@example.test")).toEqual([
      expect.objectContaining({
        template: "already-registered",
        data: expect.objectContaining({ name: "Ana" }),
      }),
    ]);
    expect(outbox.to("new@example.test")).toEqual([
      expect.objectContaining({ template: "verify-email" }),
    ]);
  });

  it("answers two simultaneous signups for one email with one account", async () => {
    const [a, b] = await Promise.all([
      post("/api/v1/auth/signup", valid),
      post("/api/v1/auth/signup", valid),
    ]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(a.body).toEqual(b.body);
    expect(await db().select().from(users)).toHaveLength(1);
  });

  it.each([
    [{ ...valid, password: "short" }, "password", "Use at least 12 characters"],
    [
      { ...valid, password: "x".repeat(129) },
      "password",
      "Use at most 128 characters",
    ],
    [
      { ...valid, email: "not-an-email" },
      "email",
      "Enter a valid email address",
    ],
    [{ ...valid, name: "   " }, "name", "Enter your name"],
  ])("rejects bad input %#", async (input, field, message) => {
    const response = await post("/api/v1/auth/signup", input);

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      error: { code: "validation", fields: { [field]: [message] } },
    });
    expect(await db().select().from(users)).toEqual([]);
    expect(outbox.sent).toEqual([]);
  });

  it("rejects a missing or non-JSON body", async () => {
    const response = await api.request("POST", "/api/v1/auth/signup", {
      headers: { origin: ORIGIN },
    });
    expect(response.status).toBe(422);
  });

  it("refuses a request from another site", async () => {
    const response = await api.post("/api/v1/auth/signup", {
      json: valid,
      headers: { origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
    expect(await db().select().from(users)).toEqual([]);
  });
});

describe("POST /api/v1/auth/verify-email", () => {
  async function signUpAna() {
    await post("/api/v1/auth/signup", valid);
    return emailedToken(valid.email);
  }
  const verifiedAt = async () =>
    (await db().select().from(users))[0]!.emailVerifiedAt;

  it("verifies the email", async () => {
    const token = await signUpAna();
    const response = await post("/api/v1/auth/verify-email", { token });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "verified" });
    expect(await verifiedAt()).toBeInstanceOf(Date);
    const actions = (await db().select().from(auditLog)).map((a) => a.action);
    expect(actions).toContain("user.email_verified");
  });

  it("works once: a reused token is refused", async () => {
    const token = await signUpAna();
    await post("/api/v1/auth/verify-email", { token });
    const first = await verifiedAt();

    const again = await post("/api/v1/auth/verify-email", { token });
    expect(again.status).toBe(400);
    expect(again.body).toMatchObject({ error: { code: "invalid_token" } });
    expect(await verifiedAt()).toEqual(first);
  });

  it("works once even when sent twice at the same moment", async () => {
    const token = await signUpAna();
    const results = await Promise.all([
      post("/api/v1/auth/verify-email", { token }),
      post("/api/v1/auth/verify-email", { token }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("refuses an expired token and leaves the email unverified", async () => {
    const token = await signUpAna();
    await db()
      .update(authTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) });

    const response = await post("/api/v1/auth/verify-email", { token });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "invalid_token" } });
    expect(await verifiedAt()).toBeNull();
  });

  it.each(["not-a-real-token", "x".repeat(43)])(
    "refuses an invalid token %#",
    async (token) => {
      await signUpAna();
      const response = await post("/api/v1/auth/verify-email", { token });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "invalid_token" } });
      expect(await verifiedAt()).toBeNull();
    },
  );

  it("refuses a missing token", async () => {
    const response = await post("/api/v1/auth/verify-email", {});
    expect(response.status).toBe(422);
  });

  it("does not accept a token meant for another purpose", async () => {
    const token = await signUpAna();
    await db().update(authTokens).set({ purpose: "PASSWORD_RESET" });
    const response = await post("/api/v1/auth/verify-email", { token });
    expect(response.status).toBe(400);
    expect(await verifiedAt()).toBeNull();
  });
});

describe("POST /api/v1/auth/resend-verification", () => {
  it("sends a new link, and the old link stops working", async () => {
    await post("/api/v1/auth/signup", valid);
    const oldToken = emailedToken(valid.email);

    const response = await post("/api/v1/auth/resend-verification", {
      email: "ANA@example.test",
    });
    expect(response.status).toBe(202);
    expect(response.body).toEqual(CHECK_EMAIL);
    expect(outbox.to(valid.email)).toHaveLength(2);

    const newToken = emailedToken(valid.email);
    expect(newToken).not.toBe(oldToken);
    const old = await post("/api/v1/auth/verify-email", { token: oldToken });
    expect(old.status).toBe(400);
    const fresh = await post("/api/v1/auth/verify-email", { token: newToken });
    expect(fresh.status).toBe(200);
  });

  it("answers the same, and sends nothing, for an unknown or verified address", async () => {
    await createUser({ email: "done@example.test", verified: true });

    const unknown = await post("/api/v1/auth/resend-verification", {
      email: "nobody@example.test",
    });
    const verified = await post("/api/v1/auth/resend-verification", {
      email: "done@example.test",
    });

    expect(unknown.status).toBe(202);
    expect(verified.status).toBe(202);
    expect(unknown.body).toEqual(CHECK_EMAIL);
    expect(verified.body).toEqual(CHECK_EMAIL);
    expect(outbox.sent).toEqual([]);
  });

  it("rejects a malformed email", async () => {
    const response = await post("/api/v1/auth/resend-verification", {
      email: "nope",
    });
    expect(response.status).toBe(422);
  });
});

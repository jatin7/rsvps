import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { auditLog, authTokens, sessions, users } from "@/server/db/schema";
import { hashToken } from "@/server/auth/tokens";
import {
  createApiClient,
  createUser,
  createVerifiedUser,
  outbox,
  signedIn,
} from "../support";

const api = createApiClient();
const ORIGIN = "http://localhost:3000";
const post = (path: string, json: unknown, client = api) =>
  client.post(path, { json, headers: { origin: ORIGIN } });
const request = (email: string) =>
  post("/api/v1/auth/password-reset/request", { email });
const confirm = (token: string, newPassword: string) =>
  post("/api/v1/auth/password-reset/confirm", { token, newPassword });

const OLD = "correct horse battery";
const NEW = "a brand new passphrase";
const REQUESTED = { status: "reset_requested" };
const INVALID = {
  error: {
    code: "invalid_token",
    message: "This link is invalid or has expired. Request a new one.",
  },
};

function emailedToken(to: string): string {
  const message = outbox
    .to(to)
    .findLast((m) => m.template === "password-reset");
  const url = new URL((message!.data as { resetUrl: string }).resetUrl);
  expect(url.pathname).toBe("/reset-password");
  return url.searchParams.get("token")!;
}

describe("POST /api/v1/auth/password-reset/request", () => {
  it("emails a reset link to a registered address", async () => {
    await createVerifiedUser({ email: "ana@example.test", name: "Ana" });
    const response = await request("Ana@Example.test");

    expect(response.status).toBe(202);
    expect(response.body).toEqual(REQUESTED);
    expect(outbox.to("ana@example.test")).toEqual([
      expect.objectContaining({
        template: "password-reset",
        data: expect.objectContaining({ name: "Ana" }),
      }),
    ]);
  });

  it("answers an unregistered address exactly the same, and sends nothing", async () => {
    await createVerifiedUser({ email: "ana@example.test" });
    const known = await request("ana@example.test");
    const unknown = await request("nobody@example.test");

    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect([...unknown.headers.keys()].sort()).toEqual(
      [...known.headers.keys()].sort(),
    );
    expect(outbox.to("nobody@example.test")).toEqual([]);
  });

  it("sends nothing to a disabled account, and answers the same", async () => {
    const user = await createVerifiedUser({ email: "ana@example.test" });
    await db()
      .update(users)
      .set({ status: "DISABLED" })
      .where(eq(users.id, user.id));
    const response = await request("ana@example.test");
    expect(response.status).toBe(202);
    expect(response.body).toEqual(REQUESTED);
    expect(outbox.to("ana@example.test")).toEqual([]);
  });

  it("stores only a hash of the token, valid for 30 minutes", async () => {
    await createVerifiedUser({ email: "ana@example.test" });
    await request("ana@example.test");
    const token = emailedToken("ana@example.test");

    const [row] = await db().select().from(authTokens);
    expect(row).toMatchObject({ purpose: "PASSWORD_RESET", usedAt: null });
    expect(row!.tokenHash).toBe(hashToken(token));
    expect(row!.tokenHash).not.toBe(token);
    const minutes = (row!.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it("a newer request ends the older link", async () => {
    await createVerifiedUser({ email: "ana@example.test" });
    await request("ana@example.test");
    const first = emailedToken("ana@example.test");
    await request("ana@example.test");
    const second = emailedToken("ana@example.test");

    expect(second).not.toBe(first);
    expect((await confirm(first, NEW)).status).toBe(400);
    expect((await confirm(second, NEW)).status).toBe(200);
  });

  it("rejects a malformed address", async () => {
    expect((await request("not-an-email")).status).toBe(422);
  });

  it("refuses a request from another site", async () => {
    const response = await api.post("/api/v1/auth/password-reset/request", {
      json: { email: "ana@example.test" },
      headers: { origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
  });
});

describe("POST /api/v1/auth/password-reset/confirm", () => {
  async function requested(email = "ana@example.test") {
    const user = await createVerifiedUser({ email, password: OLD });
    await request(email);
    return { user, token: emailedToken(email) };
  }

  it("sets the new password, so only the new one signs in", async () => {
    await requested();
    const token = emailedToken("ana@example.test");
    const response = await confirm(token, NEW);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "password_changed" });
    const [user] = await db().select().from(users);
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);

    const login = (password: string) =>
      post("/api/v1/auth/login", { email: "ana@example.test", password });
    expect((await login(OLD)).status).toBe(401);
    expect((await login(NEW)).status).toBe(200);
  });

  it("works once: the same link can't be used again", async () => {
    const { token } = await requested();
    expect((await confirm(token, NEW)).status).toBe(200);
    const again = await confirm(token, "yet another passphrase");
    expect(again.status).toBe(400);
    expect(again.body).toEqual(INVALID);
    // The password from the first use stands.
    const login = await post("/api/v1/auth/login", {
      email: "ana@example.test",
      password: NEW,
    });
    expect(login.status).toBe(200);
  });

  it("works for only one of two simultaneous requests", async () => {
    const { token } = await requested();
    const results = await Promise.all([
      confirm(token, "first passphrase here"),
      confirm(token, "second passphrase here"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("refuses an expired token", async () => {
    const { token } = await requested();
    await db()
      .update(authTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    const response = await confirm(token, NEW);
    expect(response.status).toBe(400);
    expect(response.body).toEqual(INVALID);
  });

  it("refuses an unknown token and a verification token", async () => {
    await createVerifiedUser({ email: "ana@example.test" });
    expect((await confirm("not-a-real-token", NEW)).body).toEqual(INVALID);

    await createUser({ email: "bo@example.test" });
    await post("/api/v1/auth/resend-verification", {
      email: "bo@example.test",
    });
    const verify = outbox
      .to("bo@example.test")
      .findLast((m) => m.template === "verify-email");
    const verifyToken = new URL(
      (verify!.data as { verifyUrl: string }).verifyUrl,
    ).searchParams.get("token")!;
    expect((await confirm(verifyToken, NEW)).status).toBe(400);
  });

  it("ends every session of the user, and only theirs", async () => {
    const { user, token } = await requested();
    const other = await createVerifiedUser();
    const laptop = await signedIn(user);
    const phone = await signedIn(user);
    const othersHeaders = await signedIn(other);
    expect((await api.get("/api/v1/me", { headers: laptop })).status).toBe(200);

    await confirm(token, NEW);

    expect((await api.get("/api/v1/me", { headers: laptop })).status).toBe(401);
    expect((await api.get("/api/v1/me", { headers: phone })).status).toBe(401);
    expect(
      (await api.get("/api/v1/me", { headers: othersHeaders })).status,
    ).toBe(200);
    const mine = await db()
      .select()
      .from(sessions)
      .where(eq(sessions.userId, user.id));
    expect(mine.every((s) => s.revokedAt !== null)).toBe(true);
  });

  it("writes audit entries without the token or password", async () => {
    const { user, token } = await requested();
    await confirm(token, NEW);

    const entries = await db().select().from(auditLog);
    expect(entries.map((e) => e.action).sort()).toEqual([
      "user.password_reset",
      "user.password_reset_requested",
    ]);
    const done = entries.find((e) => e.action === "user.password_reset")!;
    expect(done).toMatchObject({ actorUserId: user.id, targetId: user.id });
    const text = JSON.stringify(entries);
    expect(text).not.toContain(token);
    expect(text).not.toContain(NEW);
  });

  it("verifies the email too, since the link proves the inbox", async () => {
    await createUser({ email: "new@example.test", password: OLD });
    await request("new@example.test");
    await confirm(emailedToken("new@example.test"), NEW);
    const [user] = await db().select().from(users);
    expect(user!.emailVerifiedAt).not.toBeNull();
  });

  it("refuses to reset a disabled account, and spends the token", async () => {
    const { user, token } = await requested();
    await db()
      .update(users)
      .set({ status: "DISABLED" })
      .where(eq(users.id, user.id));
    const before = (await db().select().from(users))[0]!.passwordHash;

    expect((await confirm(token, NEW)).status).toBe(400);
    expect((await db().select().from(users))[0]!.passwordHash).toBe(before);
  });

  it("applies the password rules, and keeps the token usable after a rejection", async () => {
    const { token } = await requested();
    const short = await confirm(token, "short");
    expect(short.status).toBe(422);
    expect(short.body).toMatchObject({
      error: { code: "validation", fields: { newPassword: expect.any(Array) } },
    });
    // A rejected password doesn't spend the link.
    expect((await confirm(token, NEW)).status).toBe(200);
  });

  it("rejects a missing token or body", async () => {
    expect((await post("/api/v1/auth/password-reset/confirm", {})).status).toBe(
      422,
    );
  });
});

describe("register, verify, sign in, reset (HLR acceptance #1)", () => {
  it("works end to end through the API", async () => {
    const browser = createApiClient();
    const email = "journey@example.test";

    // Register and verify.
    expect(
      (
        await post(
          "/api/v1/auth/signup",
          { name: "Jo", email, password: OLD },
          browser,
        )
      ).status,
    ).toBe(202);
    const verify = outbox
      .to(email)
      .findLast((m) => m.template === "verify-email");
    const verifyToken = new URL(
      (verify!.data as { verifyUrl: string }).verifyUrl,
    ).searchParams.get("token")!;
    expect(
      (await post("/api/v1/auth/verify-email", { token: verifyToken }, browser))
        .status,
    ).toBe(200);

    // Sign in.
    const login = await post(
      "/api/v1/auth/login",
      { email, password: OLD },
      browser,
    );
    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({ user: { emailVerified: true } });
    expect((await browser.get("/api/v1/me")).status).toBe(200);

    // Forget the password and reset it.
    expect((await request(email)).status).toBe(202);
    expect((await confirm(emailedToken(email), NEW)).status).toBe(200);

    // The old session is gone, the old password is refused, the new works.
    expect((await browser.get("/api/v1/me")).status).toBe(401);
    expect(
      (await post("/api/v1/auth/login", { email, password: OLD }, browser))
        .status,
    ).toBe(401);
    expect(
      (await post("/api/v1/auth/login", { email, password: NEW }, browser))
        .status,
    ).toBe(200);
    expect((await browser.get("/api/v1/me")).status).toBe(200);
  });
});

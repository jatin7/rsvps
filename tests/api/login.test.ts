import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { auditLog, sessions, users } from "@/server/db/schema";
import {
  createApiClient,
  createUser,
  createVerifiedUser,
  signedIn,
} from "../support";

const api = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });
const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const login = (email: string, password: string, client = api) =>
  client.post("/api/v1/auth/login", {
    json: { email, password },
    headers: { origin: ORIGIN },
  });

const GENERIC = {
  error: { code: "unauthorized", message: "Invalid email or password." },
};

describe("POST /api/v1/auth/login", () => {
  it("signs a user in with a secure session cookie and a CSRF token", async () => {
    const user = await createVerifiedUser({
      email: "ana@example.test",
      name: "Ana",
      password: PASSWORD,
    });
    const client = createApiClient();
    const response = await login("Ana@Example.test", PASSWORD, client);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: user.id,
        name: "Ana",
        email: "ana@example.test",
        emailVerified: true,
      },
      csrfToken: expect.stringMatching(/^[\w-]{40,}$/),
    });
    expect(response.headers.get("cache-control")).toBe("no-store");

    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^rsvp_session=[\w-]{40,};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toMatch(/Expires=/);

    // The cookie works (the client keeps it), and only a hash is stored.
    expect((await client.get("/api/v1/me")).status).toBe(200);
    const [row] = await db().select().from(sessions);
    const token = cookie.match(/rsvp_session=([^;]+)/)![1]!;
    expect(row!.tokenHash).not.toBe(token);
    expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 864e5);

    const actions = (await db().select().from(auditLog)).map((a) => a.action);
    expect(actions).toContain("auth.login");
  });

  it("lets an unverified user sign in (protected features still refuse them)", async () => {
    await createUser({ email: "new@example.test", password: PASSWORD });
    const client = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });
    const response = await login("new@example.test", PASSWORD, client);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ user: { emailVerified: false } });
    const gated = await client.get("/api/test/verified-only");
    expect(gated.status).toBe(403);
    expect(gated.body).toMatchObject({ error: { code: "email_not_verified" } });
  });

  it("answers an unknown email and a wrong password identically", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });

    const wrong = await login("ana@example.test", "not the password!!");
    const unknown = await login("nobody@example.test", PASSWORD);

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(wrong.status);
    expect(wrong.body).toEqual(GENERIC);
    expect(unknown.body).toEqual(GENERIC);
    expect(unknown.headers.get("set-cookie")).toBeNull();
    expect(wrong.headers.get("set-cookie")).toBeNull();
    expect(await db().select().from(sessions)).toEqual([]);
  });

  it("refuses a disabled user with the same answer", async () => {
    const user = await createVerifiedUser({
      email: "ana@example.test",
      password: PASSWORD,
    });
    await db()
      .update(users)
      .set({ status: "DISABLED" })
      .where(eq(users.id, user.id));

    const response = await login("ana@example.test", PASSWORD);
    expect(response.status).toBe(401);
    expect(response.body).toEqual(GENERIC);
    expect(await db().select().from(sessions)).toEqual([]);
  });

  it("refuses an account that has no password (invited or social only)", async () => {
    await createVerifiedUser({ email: "ana@example.test" });
    const response = await login("ana@example.test", PASSWORD);
    expect(response.status).toBe(401);
    expect(response.body).toEqual(GENERIC);
  });

  it("records failures without the address or password", async () => {
    await login("nobody@example.test", "whatever-it-was-1");
    const [entry] = await db().select().from(auditLog);
    expect(entry).toMatchObject({
      action: "auth.login_failed",
      metadata: { reason: "unknown_email" },
    });
    expect(JSON.stringify(entry)).not.toContain("nobody@example.test");
    expect(JSON.stringify(entry)).not.toContain("whatever-it-was-1");
  });

  it("rotates the session: signing in again ends the one the browser had", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const client = createApiClient();
    await login("ana@example.test", PASSWORD, client);
    const [first] = await db().select().from(sessions);

    await login("ana@example.test", PASSWORD, client);
    const all = await db().select().from(sessions);
    expect(all).toHaveLength(2);
    const old = all.find((s) => s.id === first!.id)!;
    expect(old.revokedAt).not.toBeNull();
    expect(all.find((s) => s.id !== first!.id)!.revokedAt).toBeNull();
  });

  it("ignores a session token planted before sign-in", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const response = await api.post("/api/v1/auth/login", {
      json: { email: "ana@example.test", password: PASSWORD },
      headers: { origin: ORIGIN, cookie: "rsvp_session=planted-by-attacker" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).not.toContain(
      "planted-by-attacker",
    );
  });

  it("rejects malformed input", async () => {
    const response = await login("not-an-email", "");
    expect(response.status).toBe(422);
  });

  it("refuses a request from another site", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const response = await api.post("/api/v1/auth/login", {
      json: { email: "ana@example.test", password: PASSWORD },
      headers: { origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
  });
});

describe("POST /api/v1/auth/logout", () => {
  it("ends the session on the server, so the old cookie stops working", async () => {
    const user = await createVerifiedUser();
    const headers = await signedIn(user);
    expect((await api.get("/api/v1/me", { headers })).status).toBe(200);

    const out = await api.post("/api/v1/auth/logout", { headers });
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toMatch(/^rsvp_session=;.*Max-Age=0/);

    const [row] = await db().select().from(sessions);
    expect(row!.revokedAt).not.toBeNull();
    // Even a copy of the cookie someone kept is refused now.
    const again = await api.get("/api/v1/me", { headers });
    expect(again.status).toBe(401);
  });

  it("works for an unverified user", async () => {
    const user = await createUser();
    const out = await api.post("/api/v1/auth/logout", {
      headers: await signedIn(user),
    });
    expect(out.status).toBe(204);
  });

  it("answers 401 when not signed in", async () => {
    const out = await api.post("/api/v1/auth/logout", {
      headers: { origin: ORIGIN },
    });
    expect(out.status).toBe(401);
  });

  it("works through the cookie jar after login, like a browser", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const client = createApiClient();
    const { body } = await login("ana@example.test", PASSWORD, client);
    const { csrfToken } = body as { csrfToken: string };

    const out = await client.post("/api/v1/auth/logout", {
      headers: { "x-csrf-token": csrfToken },
    });
    expect(out.status).toBe(204);
    expect((await client.get("/api/v1/me")).status).toBe(401);
  });
});

describe("CSRF token on requests that change data", () => {
  const PATH = "/api/test/verified-only";

  it("rejects a signed-in request without the token, or with a wrong one", async () => {
    const user = await createVerifiedUser();
    const { cookie } = await signedIn(user);

    const missing = await api.post(PATH, { headers: { cookie } });
    expect(missing.status).toBe(403);
    expect(missing.body).toMatchObject({ error: { code: "forbidden" } });

    const wrong = await api.post(PATH, {
      headers: { cookie, "x-csrf-token": "nope" },
    });
    expect(wrong.status).toBe(403);
  });

  it("rejects another session's token", async () => {
    const a = await signedIn(await createVerifiedUser());
    const b = await signedIn(await createVerifiedUser());
    const response = await api.post(PATH, {
      headers: { cookie: a.cookie, "x-csrf-token": b["x-csrf-token"] },
    });
    expect(response.status).toBe(403);
  });

  it("accepts the right token, and needs none to read", async () => {
    const headers = await signedIn(await createVerifiedUser());
    expect((await api.post(PATH, { headers })).status).toBe(200);
    expect(
      (await api.get(PATH, { headers: { cookie: headers.cookie } })).status,
    ).toBe(200);
  });

  it("answers 401 before 403 when nobody is signed in", async () => {
    expect((await api.post(PATH, { headers: {} })).status).toBe(401);
  });

  it("gives a signed-in page its token at GET /api/v1/auth/csrf", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const client = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });
    const { body } = await login("ana@example.test", PASSWORD, client);
    const fetched = await client.get("/api/v1/auth/csrf");
    expect(fetched.body).toEqual({
      csrfToken: (body as { csrfToken: string }).csrfToken,
    });
  });
});

describe("sessions after sign-in", () => {
  it("rejects a disabled user's live session on its next request", async () => {
    const user = await createVerifiedUser();
    const headers = await signedIn(user);
    expect((await api.get("/api/v1/me", { headers })).status).toBe(200);

    await db()
      .update(users)
      .set({ status: "DISABLED" })
      .where(eq(users.id, user.id));
    const response = await api.get("/api/v1/me", { headers });
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: "unauthorized" } });
  });

  it("ends a session unused for 7 days, and keeps one used since", async () => {
    const user = await createVerifiedUser();
    const headers = await signedIn(user);
    const days = (n: number) => new Date(Date.now() - n * 864e5);

    await db()
      .update(sessions)
      .set({ updatedAt: days(6) });
    expect((await api.get("/api/v1/me", { headers })).status).toBe(200);
    // That request counted as activity.
    const [touched] = await db().select().from(sessions);
    expect(Date.now() - touched!.updatedAt.getTime()).toBeLessThan(60_000);

    await db()
      .update(sessions)
      .set({ updatedAt: days(8) });
    expect((await api.get("/api/v1/me", { headers })).status).toBe(401);
  });

  it("ends a session 30 days after sign-in, however active it is", async () => {
    const user = await createVerifiedUser();
    const headers = await signedIn(user);
    await db()
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await api.get("/api/v1/me", { headers })).status).toBe(401);
  });
});

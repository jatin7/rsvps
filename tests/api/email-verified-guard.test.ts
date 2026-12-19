import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import {
  createApiClient,
  createUser,
  createVerifiedUser,
  signedIn,
} from "../support";

const api = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });
const PROTECTED = "/api/test/verified-only";

describe("protected endpoints and email verification", () => {
  it("answers an unverified user with 403 email_not_verified", async () => {
    const user = await createUser();
    const response = await api.get(PROTECTED, {
      headers: await signedIn(user),
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: {
        code: "email_not_verified",
        message: "Verify your email address to use this feature.",
      },
    });
  });

  it("lets a verified user through", async () => {
    const user = await createVerifiedUser();
    const response = await api.get(PROTECTED, {
      headers: await signedIn(user),
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, userId: user.id });
  });

  it("answers 401 when nobody is signed in or the session is unknown", async () => {
    const none = await api.get(PROTECTED);
    const bogus = await api.get(PROTECTED, {
      headers: { cookie: "rsvp_session=not-a-session" },
    });
    expect(none.status).toBe(401);
    expect(none.body).toMatchObject({ error: { code: "unauthorized" } });
    expect(bogus.status).toBe(401);
  });

  it("answers 401 for an ended or expired session and for a disabled user", async () => {
    const user = await createVerifiedUser();

    const ended = await signedIn(user);
    expect((await api.get(PROTECTED, { headers: ended })).status).toBe(200);
    await db().update(sessions).set({ revokedAt: new Date() });
    expect((await api.get(PROTECTED, { headers: ended })).status).toBe(401);

    const expired = await signedIn(user);
    await db()
      .update(sessions)
      .set({ revokedAt: null, expiresAt: new Date(Date.now() - 1000) });
    expect((await api.get(PROTECTED, { headers: expired })).status).toBe(401);

    const live = await signedIn(user);
    expect((await api.get(PROTECTED, { headers: live })).status).toBe(200);
    await db()
      .update(users)
      .set({ status: "DISABLED" })
      .where(eq(users.id, user.id));
    expect((await api.get(PROTECTED, { headers: live })).status).toBe(401);
  });

  it("verifying the email unlocks the feature", async () => {
    const user = await createUser();
    const cookie = await signedIn(user);
    expect((await api.get(PROTECTED, { headers: cookie })).status).toBe(403);

    await db()
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(eq(users.id, user.id));
    expect((await api.get(PROTECTED, { headers: cookie })).status).toBe(200);
  });
});

describe("GET /api/v1/me", () => {
  it("is open to an unverified user, and says so", async () => {
    const user = await createUser({ email: "ana@example.test", name: "Ana" });
    const response = await api.get("/api/v1/me", {
      headers: await signedIn(user),
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: user.id,
        name: "Ana",
        email: "ana@example.test",
        emailVerified: false,
        roles: ["USER"],
      },
    });
  });

  it("needs a signed-in user", async () => {
    expect((await api.get("/api/v1/me")).status).toBe(401);
  });
});

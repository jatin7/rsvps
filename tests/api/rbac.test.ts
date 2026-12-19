import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { auditLog } from "@/server/db/schema";
import {
  createAdmin,
  createApiClient,
  createUser,
  createVerifiedUser,
  signedIn,
} from "../support";

const api = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });

type Who = "anonymous" | "unverified" | "user" | "manager" | "admin";

async function actor(who: Who) {
  if (who === "anonymous") return { user: null, headers: {} };
  const user =
    who === "unverified"
      ? await createUser()
      : who === "admin"
        ? await createAdmin()
        : who === "manager"
          ? await createVerifiedUser({ roles: ["USER", "MANAGER"] })
          : await createVerifiedUser();
  return { user, headers: await signedIn(user) };
}

const FORBIDDEN = { error: { code: "forbidden" } };

describe("role x endpoint matrix (admin API)", () => {
  const target = "00000000-0000-4000-8000-000000000001";
  const endpoints: [string, () => Promise<{ status: number }>, Who[]][] = [];
  void endpoints;

  const cases: [Who, number][] = [
    ["anonymous", 401],
    ["unverified", 403],
    ["user", 403],
    ["manager", 403],
  ];

  for (const [who, status] of cases) {
    it(`${who} is refused (${status}) on every admin endpoint, known or not`, async () => {
      const { headers } = await actor(who);
      const paths: [string, string][] = [
        ["GET", `/api/v1/admin/users/${target}`],
        ["PUT", `/api/v1/admin/users/${target}/roles`],
        ["GET", "/api/v1/admin/anything-at-all"],
        ["POST", "/api/v1/admin/deeply/nested/path"],
      ];
      for (const [method, path] of paths) {
        const response =
          method === "GET"
            ? await api.get(path, { headers })
            : method === "PUT"
              ? await api.put(path, { headers, json: { roles: ["ADMIN"] } })
              : await api.post(path, { headers, json: {} });
        expect(response.status, `${who} ${method} ${path}`).toBe(status);
      }
    });
  }

  it("answers a USER with the standard 403 envelope", async () => {
    const { headers } = await actor("user");
    const response = await api.get(`/api/v1/admin/users/${target}`, {
      headers,
    });
    expect(response.body).toMatchObject(FORBIDDEN);
  });

  it("lets an admin through, and unknown admin paths answer 404", async () => {
    const { headers } = await actor("admin");
    expect(
      (await api.get("/api/v1/admin/nothing-here", { headers })).status,
    ).toBe(404);
    expect(
      (await api.get(`/api/v1/admin/users/${target}`, { headers })).status,
    ).toBe(404);
    expect(
      (await api.get("/api/v1/admin/users/not-a-uuid", { headers })).status,
    ).toBe(404);
  });

  it("checks the role on every request: demoting an admin takes effect at once", async () => {
    const admin = await createAdmin();
    const headers = await signedIn(admin);
    const other = await createAdmin();
    expect(
      (await api.get(`/api/v1/admin/users/${admin.id}`, { headers })).status,
    ).toBe(200);

    const demote = await api.put(`/api/v1/admin/users/${admin.id}/roles`, {
      headers: await signedIn(other),
      json: { roles: ["USER"] },
    });
    expect(demote.status).toBe(200);
    expect(
      (await api.get(`/api/v1/admin/users/${admin.id}`, { headers })).status,
    ).toBe(403);
  });

  it("needs the CSRF token to change roles", async () => {
    const admin = await createAdmin();
    const { cookie } = await signedIn(admin);
    const response = await api.put(`/api/v1/admin/users/${admin.id}/roles`, {
      headers: { cookie },
      json: { roles: ["ADMIN", "MANAGER"] },
    });
    expect(response.status).toBe(403);
  });
});

describe("role changes", () => {
  it("changes roles, answers with them, and writes an audit entry", async () => {
    const admin = await createAdmin();
    const person = await createVerifiedUser();
    const response = await api.put(`/api/v1/admin/users/${person.id}/roles`, {
      headers: await signedIn(admin),
      json: { roles: ["MANAGER"] },
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: { id: person.id, roles: ["MANAGER", "USER"] },
    });

    const read = await api.get(`/api/v1/admin/users/${person.id}`, {
      headers: await signedIn(admin),
    });
    expect(read.body).toMatchObject({
      user: { id: person.id, roles: ["MANAGER", "USER"] },
    });
    const me = await api.get("/api/v1/me", {
      headers: await signedIn(person),
    });
    expect(me.body).toMatchObject({ user: { roles: ["MANAGER", "USER"] } });

    const entries = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "user.roles_changed"));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorUserId: admin.id,
      targetType: "user",
      targetId: person.id,
      metadata: { from: ["USER"], to: ["MANAGER", "USER"] },
    });
  });

  it("writes no audit entry when nothing changes", async () => {
    const admin = await createAdmin();
    const person = await createVerifiedUser();
    await api.put(`/api/v1/admin/users/${person.id}/roles`, {
      headers: await signedIn(admin),
      json: { roles: [] },
    });
    expect(await db().select().from(auditLog)).toHaveLength(0);
  });

  it("always keeps USER and refuses unknown roles", async () => {
    const admin = await createAdmin();
    const person = await createVerifiedUser({ roles: ["USER", "MANAGER"] });
    const headers = await signedIn(admin);
    const response = await api.put(`/api/v1/admin/users/${person.id}/roles`, {
      headers,
      json: { roles: [] },
    });
    expect(response.body).toEqual({ user: { id: person.id, roles: ["USER"] } });
    const bad = await api.put(`/api/v1/admin/users/${person.id}/roles`, {
      headers,
      json: { roles: ["SUPERUSER"] },
    });
    expect(bad.status).toBe(422);
  });

  it("stops an admin removing their own admin role, and unknown users are 404", async () => {
    const admin = await createAdmin();
    const headers = await signedIn(admin);
    const own = await api.put(`/api/v1/admin/users/${admin.id}/roles`, {
      headers,
      json: { roles: ["MANAGER"] },
    });
    expect(own.status).toBe(409);
    const missing = await api.put(
      "/api/v1/admin/users/00000000-0000-4000-8000-000000000009/roles",
      { headers, json: { roles: ["MANAGER"] } },
    );
    expect(missing.status).toBe(404);
    expect(await db().select().from(auditLog)).toHaveLength(0);
  });
});

describe("ownership at the HTTP seam (role x owner matrix)", () => {
  const roles: Who[] = ["user", "manager", "admin"];

  for (const who of roles) {
    it(`${who}: sees their own resource`, async () => {
      const { user, headers } = await actor(who);
      const response = await api.get(`/api/test/owned/abc?owner=${user!.id}`, {
        headers,
      });
      expect(response.status).toBe(200);
    });

    it(`${who}: gets 404, identical to a missing one, for someone else's`, async () => {
      const { headers } = await actor(who);
      const stranger = await createVerifiedUser();
      const theirs = await api.get(`/api/test/owned/abc?owner=${stranger.id}`, {
        headers,
      });
      const missing = await api.get(`/api/test/owned/missing`, { headers });
      expect(theirs.status).toBe(404);
      expect(theirs.body).toEqual(missing.body);
      expect(missing.status).toBe(404);
    });
  }

  it("anonymous and unverified callers never reach the ownership check", async () => {
    const stranger = await createVerifiedUser();
    const path = `/api/test/owned/abc?owner=${stranger.id}`;
    expect((await api.get(path)).status).toBe(401);
    const { headers } = await actor("unverified");
    expect((await api.get(path, { headers })).status).toBe(403);
  });

  it("an admin sees another's resource only where the code says so explicitly", async () => {
    const { headers } = await actor("admin");
    const stranger = await createVerifiedUser();
    const path = `/api/test/owned/abc?owner=${stranger.id}`;
    expect((await api.get(path, { headers })).status).toBe(404);
    expect((await api.get(`${path}&adminOverride=1`, { headers })).status).toBe(
      200,
    );
    const { headers: userHeaders } = await actor("user");
    expect(
      (await api.get(`${path}&adminOverride=1`, { headers: userHeaders }))
        .status,
    ).toBe(404);
  });
});

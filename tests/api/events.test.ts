// Ticket 15: the event endpoints, through the HTTP seam.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { auditLog, events } from "@/server/db/schema";
import { findActiveEventByToken } from "@/server/events/scope";
import {
  createAdmin,
  createApiClient,
  createEvent,
  createUser,
  createVerifiedUser,
  signedIn,
} from "../support";

const api = createApiClient({ appDirs: ["app"] });

const full = {
  title: "Summer party",
  startsAt: "2027-06-01T18:00:00-05:00",
  endsAt: "2027-06-01T22:00:00-05:00",
  timeZone: "America/Chicago",
  location: "12 Elm Street",
  rsvpDeadline: "2027-05-25T12:00:00Z",
  maxGuestsPerRsvp: 6,
  themeColor: "#1A2B3C",
};

async function host() {
  const user = await createVerifiedUser();
  return { user, headers: await signedIn(user) };
}

type Body = { event: Record<string, unknown> };
type Errors = { error: { code: string; fields?: Record<string, string[]> } };

describe("POST /api/v1/events", () => {
  it("saves a draft with only a title", async () => {
    const { user, headers } = await host();
    const response = await api.post<Body>("/api/v1/events", {
      headers,
      json: { title: "  Just a title  " },
    });
    expect(response.status).toBe(201);
    expect(response.headers.get("location")).toBe(
      `/api/v1/events/${response.body.event.id}`,
    );
    expect(response.body.event).toMatchObject({
      title: "Just a title",
      status: "DRAFT",
      startsAt: null,
      timeZone: null,
      publicInviteToken: null,
    });
    const [row] = await db().select().from(events);
    expect(row!.ownerUserId).toBe(user.id);
  });

  it("saves every field, as UTC instants", async () => {
    const { headers } = await host();
    const response = await api.post<Body>("/api/v1/events", {
      headers,
      json: full,
    });
    expect(response.status).toBe(201);
    expect(response.body.event).toMatchObject({
      startsAt: "2027-06-01T23:00:00.000Z",
      endsAt: "2027-06-02T03:00:00.000Z",
      rsvpDeadline: "2027-05-25T12:00:00.000Z",
      timeZone: "America/Chicago",
      maxGuestsPerRsvp: 6,
      themeColor: "#1A2B3C",
    });
  });

  it("answers 422 with per-field details", async () => {
    const { headers } = await host();
    const response = await api.post<Errors>("/api/v1/events", {
      headers,
      json: {
        title: "",
        startsAt: "tomorrow",
        timeZone: "Mars/Olympus",
        maxGuestsPerRsvp: 0,
        themeColor: "red",
      },
    });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("validation");
    expect(Object.keys(response.body.error.fields!).sort()).toEqual([
      "maxGuestsPerRsvp",
      "startsAt",
      "themeColor",
      "timeZone",
      "title",
    ]);
  });

  it("checks the dates against each other", async () => {
    const { headers } = await host();
    const response = await api.post<Errors>("/api/v1/events", {
      headers,
      json: {
        title: "x",
        startsAt: "2027-06-01T18:00:00Z",
        endsAt: "2027-06-01T17:00:00Z",
        rsvpDeadline: "2027-06-02T00:00:00Z",
      },
    });
    expect(response.status).toBe(422);
    expect(Object.keys(response.body.error.fields!).sort()).toEqual([
      "endsAt",
      "rsvpDeadline",
    ]);
  });

  it("refuses fields a caller must not set, and bad bodies", async () => {
    const { user, headers } = await host();
    for (const extra of [
      { status: "PUBLISHED" },
      { ownerUserId: user.id },
      { publicInviteToken: "mine" },
      { deletedAt: null },
    ]) {
      const response = await api.post<Errors>("/api/v1/events", {
        headers,
        json: { title: "x", ...extra },
      });
      expect(response.status, JSON.stringify(extra)).toBe(422);
    }
    expect((await api.post("/api/v1/events", { headers })).status).toBe(422);
    expect(await db().select().from(events)).toHaveLength(0);
  });

  it("needs a signed-in, verified user with a CSRF token", async () => {
    expect(
      (await api.post("/api/v1/events", { json: { title: "x" } })).status,
    ).toBe(401);
    const unverified = await createUser();
    expect(
      (
        await api.post("/api/v1/events", {
          headers: await signedIn(unverified),
          json: { title: "x" },
        })
      ).status,
    ).toBe(403);
    const verified = await createVerifiedUser();
    const { cookie } = await signedIn(verified);
    expect(
      (
        await api.post("/api/v1/events", {
          headers: { cookie },
          json: { title: "x" },
        })
      ).status,
    ).toBe(403);
  });

  it("limits how many events one user creates per hour", async () => {
    const { headers } = await host();
    for (let i = 0; i < 30; i++) {
      expect(
        (await api.post("/api/v1/events", { headers, json: { title: "x" } }))
          .status,
      ).toBe(201);
    }
    const over = await api.post("/api/v1/events", {
      headers,
      json: { title: "x" },
    });
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBeTruthy();
  });

  it("audits the creation", async () => {
    const { user, headers } = await host();
    const response = await api.post<Body>("/api/v1/events", {
      headers,
      json: { title: "x" },
    });
    const [entry] = await db().select().from(auditLog);
    expect(entry).toMatchObject({
      actorUserId: user.id,
      action: "event.created",
      targetType: "event",
      targetId: response.body.event.id,
    });
  });
});

describe("GET /api/v1/events", () => {
  it("lists only the caller's own, undeleted events", async () => {
    const { user, headers } = await host();
    await createEvent({ ownerUserId: user.id, title: "Mine" });
    await createEvent({
      ownerUserId: user.id,
      title: "Deleted",
      deletedAt: new Date(),
    });
    await createEvent({ title: "Someone else's" });
    const response = await api.get<{ events: { title: string }[] }>(
      "/api/v1/events",
      { headers },
    );
    expect(response.body.events.map((e) => e.title)).toEqual(["Mine"]);
  });

  it("filters by status and pages", async () => {
    const { user, headers } = await host();
    for (const title of ["a", "b", "c"]) {
      await createEvent({ ownerUserId: user.id, title });
    }
    await createEvent({
      ownerUserId: user.id,
      title: "p",
      status: "PUBLISHED",
    });
    const list = async (query: string) =>
      (
        await api.get<{ events: { title: string }[] }>(
          `/api/v1/events${query}`,
          { headers },
        )
      ).body.events.map((e) => e.title);
    expect(await list("?status=PUBLISHED")).toEqual(["p"]);
    expect(await list("?limit=2")).toHaveLength(2);
    expect(await list("?limit=2&offset=2")).toHaveLength(2);
    expect(
      (await api.get("/api/v1/events?limit=1000", { headers })).status,
    ).toBe(422);
    expect(
      (await api.get("/api/v1/events?status=NOPE", { headers })).status,
    ).toBe(422);
  });

  it("needs sign-in", async () => {
    expect((await api.get("/api/v1/events")).status).toBe(401);
  });
});

describe("ownership: user A cannot reach user B's event", () => {
  async function setup() {
    const a = await host();
    const b = await host();
    const event = await createEvent({
      ownerUserId: b.user.id,
      title: "B's event",
    });
    return { a, b, event };
  }

  it("answers 404 for read, edit and delete, same as a missing event", async () => {
    const { a, event } = await setup();
    const missing = "00000000-0000-4000-8000-000000000009";
    for (const [method, id] of [
      ["GET", event.id],
      ["PATCH", event.id],
      ["DELETE", event.id],
      ["GET", missing],
      ["PATCH", missing],
      ["DELETE", missing],
      ["GET", "not-a-uuid"],
    ] as const) {
      const path = `/api/v1/events/${id}`;
      const response =
        method === "GET"
          ? await api.get(path, { headers: a.headers })
          : method === "PATCH"
            ? await api.patch(path, {
                headers: a.headers,
                json: { title: "mine now" },
              })
            : await api.delete(path, { headers: a.headers });
      expect(response.status, `${method} ${id}`).toBe(404);
      expect(response.body).toEqual({
        error: { code: "not_found", message: "Not found." },
      });
    }
    const [row] = await db()
      .select()
      .from(events)
      .where(eq(events.id, event.id));
    expect(row).toMatchObject({ title: "B's event", deletedAt: null });
    expect(
      (await db().select().from(auditLog)).filter((e) =>
        e.action.startsWith("event."),
      ),
    ).toHaveLength(0);
  });

  it("lets the owner through, and an admin, who is audited as one", async () => {
    const { b, event } = await setup();
    expect(
      (await api.get(`/api/v1/events/${event.id}`, { headers: b.headers }))
        .status,
    ).toBe(200);

    const admin = await createAdmin();
    const adminHeaders = await signedIn(admin);
    expect(
      (await api.get(`/api/v1/events/${event.id}`, { headers: adminHeaders }))
        .status,
    ).toBe(200);
    await api.patch(`/api/v1/events/${event.id}`, {
      headers: adminHeaders,
      json: { location: "Town hall" },
    });
    const [entry] = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "event.updated"));
    expect(entry).toMatchObject({
      actorUserId: admin.id,
      metadata: { fields: ["location"], asAdmin: true },
    });
  });

  it("a MANAGER has no access until they are assigned (ticket 42)", async () => {
    const { event } = await setup();
    const manager = await createVerifiedUser({ roles: ["USER", "MANAGER"] });
    expect(
      (
        await api.get(`/api/v1/events/${event.id}`, {
          headers: await signedIn(manager),
        })
      ).status,
    ).toBe(404);
  });

  it("answers 401 to anonymous callers before anything else", async () => {
    const { event } = await setup();
    for (const method of ["get", "patch", "delete"] as const) {
      expect((await api[method](`/api/v1/events/${event.id}`)).status).toBe(
        401,
      );
    }
  });
});

describe("PATCH /api/v1/events/:id", () => {
  it("changes only what is sent, and clears with null", async () => {
    const { user, headers } = await host();
    const event = await createEvent({
      ownerUserId: user.id,
      title: "Old",
      location: "Here",
      themeColor: "#000000",
    });
    const response = await api.patch<Body>(`/api/v1/events/${event.id}`, {
      headers,
      json: { title: "New", location: null },
    });
    expect(response.status).toBe(200);
    expect(response.body.event).toMatchObject({
      title: "New",
      location: null,
      themeColor: "#000000",
    });
    const [entry] = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "event.updated"));
    expect(entry!.metadata).toEqual({ fields: ["location", "title"] });
  });

  it("validates new values against the saved ones", async () => {
    const { user, headers } = await host();
    const event = await createEvent({
      ownerUserId: user.id,
      startsAt: new Date("2027-06-01T18:00:00Z"),
      rsvpDeadline: new Date("2027-05-30T18:00:00Z"),
    });
    const later = await api.patch<Errors>(`/api/v1/events/${event.id}`, {
      headers,
      json: { startsAt: "2027-05-29T18:00:00Z" },
    });
    expect(later.status).toBe(422);
    expect(Object.keys(later.body.error.fields!)).toEqual(["rsvpDeadline"]);
    const end = await api.patch<Errors>(`/api/v1/events/${event.id}`, {
      headers,
      json: { endsAt: "2027-06-01T17:59:59Z" },
    });
    expect(Object.keys(end.body.error.fields!)).toEqual(["endsAt"]);
  });

  it("refuses an empty change, unknown fields and nulling the title", async () => {
    const { user, headers } = await host();
    const event = await createEvent({ ownerUserId: user.id });
    for (const json of [{}, { status: "PUBLISHED" }, { title: null }]) {
      expect(
        (await api.patch(`/api/v1/events/${event.id}`, { headers, json }))
          .status,
        JSON.stringify(json),
      ).toBe(422);
    }
  });

  it("keeps the start and time zone of an event that isn't a draft", async () => {
    const { user, headers } = await host();
    const event = await createEvent({
      ownerUserId: user.id,
      status: "PUBLISHED",
    });
    const response = await api.patch<Errors>(`/api/v1/events/${event.id}`, {
      headers,
      json: { startsAt: null, timeZone: null },
    });
    expect(response.status).toBe(422);
    expect(Object.keys(response.body.error.fields!).sort()).toEqual([
      "startsAt",
      "timeZone",
    ]);
  });

  it("is a 404 after deletion", async () => {
    const { user, headers } = await host();
    const event = await createEvent({
      ownerUserId: user.id,
      deletedAt: new Date(),
    });
    expect(
      (
        await api.patch(`/api/v1/events/${event.id}`, {
          headers,
          json: { title: "x" },
        })
      ).status,
    ).toBe(404);
  });
});

describe("DELETE /api/v1/events/:id", () => {
  it("soft-deletes: gone from the API and lists, kept in the database, audited", async () => {
    const { user, headers } = await host();
    const event = await createEvent({
      ownerUserId: user.id,
      publicInviteToken: "public-token",
      status: "PUBLISHED",
      startsAt: new Date("2027-06-01T18:00:00Z"),
    });
    expect(await findActiveEventByToken(db(), "public-token")).toBeTruthy();

    const response = await api.delete(`/api/v1/events/${event.id}`, {
      headers,
    });
    expect(response.status).toBe(204);

    for (const method of ["get", "patch", "delete"] as const) {
      const again =
        method === "patch"
          ? await api.patch(`/api/v1/events/${event.id}`, {
              headers,
              json: { title: "x" },
            })
          : await api[method](`/api/v1/events/${event.id}`, { headers });
      expect(again.status, method).toBe(404);
    }
    const list = await api.get<{ events: unknown[] }>("/api/v1/events", {
      headers,
    });
    expect(list.body.events).toHaveLength(0);
    // The invite link stops working at once.
    expect(await findActiveEventByToken(db(), "public-token")).toBeUndefined();

    const [row] = await db()
      .select()
      .from(events)
      .where(eq(events.id, event.id));
    expect(row!.deletedAt).toBeInstanceOf(Date);
    const entries = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "event.deleted"));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorUserId: user.id,
      targetType: "event",
      targetId: event.id,
    });
  });

  it("needs the CSRF token", async () => {
    const { user } = await host();
    const event = await createEvent({ ownerUserId: user.id });
    const owner = await signedIn(user);
    const response = await api.delete(`/api/v1/events/${event.id}`, {
      headers: { cookie: owner.cookie },
    });
    expect(response.status).toBe(403);
    expect(
      (await db().select().from(events).where(eq(events.id, event.id)))[0]!
        .deletedAt,
    ).toBeNull();
  });
});

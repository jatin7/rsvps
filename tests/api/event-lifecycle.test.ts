// Ticket 19: publish and cancel, through the HTTP seam.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { auditLog, events } from "@/server/db/schema";
import {
  createAdmin,
  createApiClient,
  createEvent,
  createVerifiedUser,
  signedIn,
} from "../support";

const api = createApiClient({ appDirs: ["app"] });

type Body = {
  event: {
    id: string;
    status: string;
    publicInviteToken: string | null;
    inviteUrl: string | null;
  };
};
type Errors = {
  error: { code: string; message: string; fields?: Record<string, string[]> };
};
type Result = Body & Errors;

async function setup(over: Parameters<typeof createEvent>[0] = {}) {
  const user = await createVerifiedUser();
  const headers = await signedIn(user);
  const event = await createEvent({ ownerUserId: user.id, ...over });
  return { user, headers, event };
}
const publish = (s: {
  event: { id: string };
  headers: Record<string, string>;
}) =>
  api.post<Result>(`/api/v1/events/${s.event.id}/publish`, {
    headers: s.headers,
  });
const cancel = (s: {
  event: { id: string };
  headers: Record<string, string>;
}) =>
  api.post<Result>(`/api/v1/events/${s.event.id}/cancel`, {
    headers: s.headers,
  });
const row = async (id: string) =>
  (await db().select().from(events).where(eq(events.id, id)))[0]!;

describe("publish", () => {
  it("publishes a complete draft and returns the invite link", async () => {
    const s = await setup();
    const r = await publish(s);
    expect(r.status).toBe(200);
    expect(r.body.event.status).toBe("PUBLISHED");
    const token = r.body.event.publicInviteToken!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(r.body.event.inviteUrl).toMatch(new RegExp(`/i/${token}$`));
    const stored = await row(s.event.id);
    expect(stored.status).toBe("PUBLISHED");
    expect(stored.publishedAt).toBeInstanceOf(Date);
    expect(stored.publicInviteToken).toBe(token);
  });

  it("makes a different, unrelated token for every event", async () => {
    const a = await setup();
    const b = await setup();
    const ta = (await publish(a)).body.event.publicInviteToken!;
    const tb = (await publish(b)).body.event.publicInviteToken!;
    expect(ta).not.toBe(tb);
    // Nothing from the event in it: not the id, not the owner, not the title.
    for (const [token, s] of [
      [ta, a],
      [tb, b],
    ] as const) {
      expect(token.toLowerCase()).not.toContain(
        s.event.id.replaceAll("-", "").slice(0, 8),
      );
      expect(Buffer.from(token, "base64url").toString("latin1")).not.toContain(
        s.event.title,
      );
    }
  });

  it("a draft has no invite link", async () => {
    const s = await setup();
    const r = await api.get<Body>(`/api/v1/events/${s.event.id}`, {
      headers: s.headers,
    });
    expect(r.body.event.publicInviteToken).toBeNull();
    expect(r.body.event.inviteUrl).toBeNull();
  });

  it("422 lists every missing field and publishes nothing", async () => {
    const s = await setup({ startsAt: null, timeZone: null });
    const r = await publish(s);
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("validation");
    expect(Object.keys(r.body.error.fields!).sort()).toEqual([
      "startsAt",
      "timeZone",
    ]);
    const stored = await row(s.event.id);
    expect(stored.status).toBe("DRAFT");
    expect(stored.publicInviteToken).toBeNull();
  });

  it("422 when the start time has already passed", async () => {
    const s = await setup({ startsAt: new Date(Date.now() - 86_400_000) });
    const r = await publish(s);
    expect(r.status).toBe(422);
    expect(r.body.error.fields!.startsAt![0]).toMatch(/in the past/);
  });

  it("409 for an event that is already published, and the link stays", async () => {
    const s = await setup();
    const first = (await publish(s)).body.event.publicInviteToken;
    const again = await publish(s);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("conflict");
    expect(again.body.error.message).toMatch(/already published/);
    expect((await row(s.event.id)).publicInviteToken).toBe(first);
  });

  it("409 for a cancelled event", async () => {
    const s = await setup();
    await publish(s);
    await cancel(s);
    const r = await publish(s);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/cancelled/);
    expect((await row(s.event.id)).status).toBe("CANCELLED");
  });

  it("two requests at once publish once", async () => {
    const s = await setup();
    const [a, b] = await Promise.all([publish(s), publish(s)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const audits = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, s.event.id));
    expect(audits.filter((x) => x.action === "event.published")).toHaveLength(
      1,
    );
  });

  it("is audited, without the token", async () => {
    const s = await setup();
    const token = (await publish(s)).body.event.publicInviteToken!;
    const audits = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, s.event.id));
    const entry = audits.find((x) => x.action === "event.published")!;
    expect(entry.actorUserId).toBe(s.user.id);
    expect(JSON.stringify(entry)).not.toContain(token);
  });

  it("only the owner (or an admin) can publish; others get 404", async () => {
    const s = await setup();
    const other = await signedIn(await createVerifiedUser());
    const r = await api.post<Errors>(`/api/v1/events/${s.event.id}/publish`, {
      headers: other,
    });
    expect(r.status).toBe(404);
    expect((await row(s.event.id)).status).toBe("DRAFT");
    const admin = await signedIn(await createAdmin());
    expect(
      (
        await api.post<Result>(`/api/v1/events/${s.event.id}/publish`, {
          headers: admin,
        })
      ).status,
    ).toBe(200);
  });

  it("needs a signed-in, verified user and the CSRF token", async () => {
    const s = await setup();
    const anon = await api.post<Errors>(`/api/v1/events/${s.event.id}/publish`);
    expect(anon.status).toBe(401);
    const { "x-csrf-token": _omit, ...noCsrf } = s.headers;
    void _omit;
    const r = await api.post<Errors>(`/api/v1/events/${s.event.id}/publish`, {
      headers: noCsrf,
    });
    expect(r.status).toBe(403);
  });

  it("404 for a missing or deleted event", async () => {
    const s = await setup();
    const missing = await api.post<Errors>(
      "/api/v1/events/00000000-0000-4000-8000-000000000000/publish",
      { headers: s.headers },
    );
    expect(missing.status).toBe(404);
    await db()
      .update(events)
      .set({ deletedAt: new Date() })
      .where(eq(events.id, s.event.id));
    expect((await publish(s)).status).toBe(404);
  });

  it("the token can't be set or changed through PATCH", async () => {
    const s = await setup();
    const r = await api.patch<Errors>(`/api/v1/events/${s.event.id}`, {
      headers: s.headers,
      json: { publicInviteToken: "mine", status: "PUBLISHED" },
    });
    expect(r.status).toBe(422);
    expect((await row(s.event.id)).publicInviteToken).toBeNull();
  });
});

describe("cancel", () => {
  it("cancels a published event and keeps its link", async () => {
    const s = await setup();
    const token = (await publish(s)).body.event.publicInviteToken;
    const r = await cancel(s);
    expect(r.status).toBe(200);
    expect(r.body.event.status).toBe("CANCELLED");
    expect(r.body.event.publicInviteToken).toBe(token);
    const stored = await row(s.event.id);
    expect(stored.cancelledAt).toBeInstanceOf(Date);
    // The invite page can still find it, to say "cancelled" (ticket 27).
    const audits = await db()
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, s.event.id));
    expect(audits.map((a) => a.action)).toContain("event.cancelled");
  });

  it("409 for a draft, for a cancelled event, and for one that is over", async () => {
    const draft = await setup();
    const a = await cancel(draft);
    expect(a.status).toBe(409);
    expect(a.body.error.message).toMatch(/still a draft/);

    const done = await setup();
    await publish(done);
    await cancel(done);
    const b = await cancel(done);
    expect(b.status).toBe(409);
    expect(b.body.error.message).toMatch(/cancelled/);

    const over = await setup();
    await publish(over);
    await db()
      .update(events)
      .set({ startsAt: new Date(Date.now() - 10 * 3_600_000) })
      .where(eq(events.id, over.event.id));
    const c = await cancel(over);
    expect(c.status).toBe(409);
    expect(c.body.error.message).toMatch(/over/);
  });

  it("only the owner (or an admin) can cancel", async () => {
    const s = await setup();
    await publish(s);
    const other = await signedIn(await createVerifiedUser());
    const r = await api.post<Errors>(`/api/v1/events/${s.event.id}/cancel`, {
      headers: other,
    });
    expect(r.status).toBe(404);
    expect((await row(s.event.id)).status).toBe("PUBLISHED");
  });
});

describe("a published event that has ended", () => {
  async function ended() {
    const s = await setup();
    await publish(s);
    await db()
      .update(events)
      .set({ startsAt: new Date(Date.now() - 10 * 3_600_000) })
      .where(eq(events.id, s.event.id));
    return s;
  }

  it("reads as COMPLETED on its own, without any job", async () => {
    const s = await ended();
    const r = await api.get<Body>(`/api/v1/events/${s.event.id}`, {
      headers: s.headers,
    });
    expect(r.body.event.status).toBe("COMPLETED");
  });

  it("a later end time keeps it open", async () => {
    const s = await ended();
    await db()
      .update(events)
      .set({ endsAt: new Date(Date.now() + 3_600_000) })
      .where(eq(events.id, s.event.id));
    const r = await api.get<Body>(`/api/v1/events/${s.event.id}`, {
      headers: s.headers,
    });
    expect(r.body.event.status).toBe("PUBLISHED");
  });

  it("the list filters by what the status reads as", async () => {
    const s = await ended();
    const live = await createEvent({
      ownerUserId: s.user.id,
      title: "Still on",
    });
    await publish({ event: live, headers: s.headers });
    const list = async (status: string) =>
      (
        await api.get<{ events: { id: string }[] }>(
          `/api/v1/events?status=${status}`,
          {
            headers: s.headers,
          },
        )
      ).body.events.map((e) => e.id);
    expect(await list("COMPLETED")).toEqual([s.event.id]);
    expect(await list("PUBLISHED")).toEqual([live.id]);
    expect(await list("DRAFT")).toEqual([]);
  });
});

describe("the list sorted by start", () => {
  it("soonest first, then past (newest first), then undated drafts", async () => {
    const user = await createVerifiedUser();
    const headers = await signedIn(user);
    const day = 86_400_000;
    const mk = (title: string, offset: number | null) =>
      createEvent({
        ownerUserId: user.id,
        title,
        startsAt: offset === null ? null : new Date(Date.now() + offset * day),
        timeZone: offset === null ? null : "UTC",
      });
    await mk("far", 30);
    await mk("undated", null);
    await mk("old", -30);
    await mk("soon", 2);
    await mk("recent", -2);
    // Someone else's event never shows.
    await createEvent({ title: "not mine" });
    const r = await api.get<{ events: { title: string }[] }>(
      "/api/v1/events?sort=start",
      { headers },
    );
    expect(r.body.events.map((e) => e.title)).toEqual([
      "soon",
      "far",
      "recent",
      "old",
      "undated",
    ]);
  });

  it("rejects an unknown sort", async () => {
    const user = await createVerifiedUser();
    const r = await api.get<Errors>("/api/v1/events?sort=random", {
      headers: await signedIn(user),
    });
    expect(r.status).toBe(422);
  });
});

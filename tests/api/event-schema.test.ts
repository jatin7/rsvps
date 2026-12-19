// Ticket 14: the event tables, straight against the migrated database.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { eventCollaborators, events, users } from "@/server/db/schema";
import {
  activeEvents,
  findActiveEvent,
  includeDeleted,
} from "@/server/events/scope";
import { createEvent, createVerifiedUser } from "../support";

const start = new Date("2027-06-01T18:00:00Z");

/** The name of the constraint a failed insert broke, or the error text. */
async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const cause = (error as { cause?: { constraint?: string } }).cause;
    return cause?.constraint ?? String(error);
  }
  return null;
}

describe("event table", () => {
  it("stores an event with sensible defaults", async () => {
    const event = await createEvent({ startsAt: start });
    expect(event).toMatchObject({
      status: "DRAFT",
      publicInviteToken: null,
      publishedAt: null,
      cancelledAt: null,
      deletedAt: null,
      endsAt: null,
      rsvpDeadline: null,
      maxGuestsPerRsvp: null,
      timeZone: "America/Chicago",
    });
    expect(event.startsAt?.toISOString()).toBe("2027-06-01T18:00:00.000Z");
  });

  it("accepts the boundaries: end = start, deadline = start, 1 guest", async () => {
    const event = await createEvent({
      startsAt: start,
      endsAt: start,
      rsvpDeadline: start,
      maxGuestsPerRsvp: 1,
      themeColor: "#1A2b3C",
    });
    expect(event.id).toBeTruthy();
  });

  const invalid: [string, Partial<typeof events.$inferInsert>, string][] = [
    [
      "ends before it starts",
      { startsAt: start, endsAt: new Date(start.getTime() - 1) },
      "event_ends_after_start",
    ],
    ["allows no guests", { maxGuestsPerRsvp: 0 }, "event_max_guests_positive"],
    ["negative guests", { maxGuestsPerRsvp: -3 }, "event_max_guests_positive"],
    [
      "RSVP deadline after the start",
      { startsAt: start, rsvpDeadline: new Date(start.getTime() + 1) },
      "event_deadline_before_start",
    ],
    ["a blank title", { title: "   " }, "event_title_not_blank"],
    ["a blank time zone", { timeZone: " " }, "event_time_zone_not_blank"],
    [
      "a colour that isn't #RRGGBB",
      { themeColor: "red" },
      "event_theme_color_hex",
    ],
    ["a short colour", { themeColor: "#fff" }, "event_theme_color_hex"],
  ];

  for (const [name, values, constraint] of invalid) {
    it(`rejects ${name}`, async () => {
      expect(await rejection(createEvent(values))).toBe(constraint);
    });
  }

  it("lets a draft have just a title, but nothing else without a schedule", async () => {
    const owner = await createVerifiedUser();
    const insert = (values: Record<string, unknown>) =>
      rejection(
        db()
          .insert(events)
          .values({ ownerUserId: owner.id, ...values } as never),
      );
    expect(await insert({ title: "x" })).toBeNull();
    expect(await insert({})).toBeTruthy();
    for (const status of ["PUBLISHED", "CANCELLED", "COMPLETED"]) {
      const base = { title: "x", status };
      expect(await insert(base)).toBe("event_schedule_required_after_draft");
      expect(await insert({ ...base, startsAt: start })).toBe(
        "event_schedule_required_after_draft",
      );
      expect(await insert({ ...base, timeZone: "UTC" })).toBe(
        "event_schedule_required_after_draft",
      );
      expect(
        await insert({ ...base, startsAt: start, timeZone: "UTC" }),
      ).toBeNull();
    }
  });

  it("rejects an unknown status", async () => {
    expect(
      await rejection(createEvent({ status: "ARCHIVED" as never })),
    ).toBeTruthy();
  });

  it("keeps public invite tokens unique, and lets many drafts have none", async () => {
    await createEvent();
    await createEvent();
    await createEvent({ publicInviteToken: "abc" });
    expect(await rejection(createEvent({ publicInviteToken: "abc" }))).toBe(
      "event_public_invite_token_key",
    );
  });

  it("won't delete an owner who still has events, and needs a real owner", async () => {
    const event = await createEvent();
    expect(
      await rejection(
        db().delete(users).where(eq(users.id, event.ownerUserId)),
      ),
    ).toBe("event_owner_user_id_app_user_id_fk");
    expect(
      await rejection(
        db().insert(events).values({
          ownerUserId: "00000000-0000-4000-8000-000000000001",
          title: "x",
          startsAt: start,
          timeZone: "UTC",
        }),
      ),
    ).toBe("event_owner_user_id_app_user_id_fk");
  });

  it("round-trips instants in UTC whatever the zone", async () => {
    const event = await createEvent({
      startsAt: new Date("2027-03-14T07:30:00Z"),
      timeZone: "Pacific/Auckland",
    });
    const [row] = await db()
      .select()
      .from(events)
      .where(eq(events.id, event.id));
    expect(row!.startsAt?.toISOString()).toBe("2027-03-14T07:30:00.000Z");
    expect(row!.timeZone).toBe("Pacific/Auckland");
  });

  it("keeps the editor document and sanitized HTML side by side", async () => {
    const event = await createEvent({
      descriptionHtml: "<p>Hi</p>",
      descriptionJson: { type: "doc", content: [] },
    });
    expect(event.descriptionJson).toEqual({ type: "doc", content: [] });
  });
});

describe("default scope: soft-deleted events are left out", () => {
  it("hides a deleted event from lists and lookups", async () => {
    const owner = await createVerifiedUser();
    const kept = await createEvent({ ownerUserId: owner.id, title: "Kept" });
    const gone = await createEvent({ ownerUserId: owner.id, title: "Gone" });
    await db()
      .update(events)
      .set({ deletedAt: new Date() })
      .where(eq(events.id, gone.id));

    const listed = await activeEvents(db(), eq(events.ownerUserId, owner.id));
    expect(listed.map((e) => e.title)).toEqual(["Kept"]);
    expect(await findActiveEvent(db(), kept.id)).toMatchObject({ id: kept.id });
    expect(await findActiveEvent(db(), gone.id)).toBeUndefined();

    const all = await includeDeleted(db(), eq(events.ownerUserId, owner.id));
    expect(all).toHaveLength(2);
  });
});

describe("event collaborators", () => {
  it("assigns a user once per event, as MANAGER", async () => {
    const event = await createEvent();
    const helper = await createVerifiedUser();
    const [row] = await db()
      .insert(eventCollaborators)
      .values({ eventId: event.id, userId: helper.id })
      .returning();
    expect(row!.role).toBe("MANAGER");
    expect(
      await rejection(
        db()
          .insert(eventCollaborators)
          .values({ eventId: event.id, userId: helper.id }),
      ),
    ).toBe("event_collaborator_event_user_key");
    const other = await createEvent();
    await db()
      .insert(eventCollaborators)
      .values({ eventId: other.id, userId: helper.id });
  });

  it("goes when the event or the user goes", async () => {
    const event = await createEvent();
    const helper = await createVerifiedUser();
    await db()
      .insert(eventCollaborators)
      .values({ eventId: event.id, userId: helper.id });
    await db().delete(users).where(eq(users.id, helper.id));
    expect(await db().select().from(eventCollaborators)).toHaveLength(0);

    const second = await createVerifiedUser();
    await db()
      .insert(eventCollaborators)
      .values({ eventId: event.id, userId: second.id });
    await db().delete(events).where(eq(events.id, event.id));
    expect(await db().select().from(eventCollaborators)).toHaveLength(0);
  });

  it("rejects a role that doesn't exist", async () => {
    const event = await createEvent();
    const helper = await createVerifiedUser();
    expect(
      await rejection(
        db()
          .insert(eventCollaborators)
          .values({
            eventId: event.id,
            userId: helper.id,
            role: "OWNER" as never,
          }),
      ),
    ).toBeTruthy();
  });
});

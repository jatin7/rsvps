// What the event endpoints do. Ownership comes first: an event that isn't the
// caller's is a 404, the same as one that doesn't exist (docs/rbac.md).
import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  eventDateErrors,
  type CreateEventInput,
  type UpdateEventInput,
} from "@/lib/event-schemas";
import { requireOwner } from "@/server/auth/guard";
import type { AuthUser } from "@/server/auth/session";
import { audit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { events } from "@/server/db/schema";
import { env } from "@/server/env";
import { ApiError, notFound } from "@/server/http/errors";
import { flyerVersion } from "./flyer-service";
import { DEFAULT_DURATION_HOURS, effectiveStatus } from "./lifecycle";
import { activeEvents, findActiveEvent, notDeleted } from "./scope";
import {
  DESCRIPTION_HTML_MAX,
  DESCRIPTION_TEXT_MAX,
  descriptionText,
  sanitizeDescriptionHtml,
  sanitizeDescriptionJson,
} from "./sanitize";

type EventRow = typeof events.$inferSelect;

/** The event as the API shows it. */
export function serializeEvent(event: EventRow, now: Date) {
  return {
    id: event.id,
    title: event.title,
    // A published event that has ended reads as COMPLETED (lifecycle.ts).
    status: effectiveStatus(event, now),
    startsAt: event.startsAt?.toISOString() ?? null,
    endsAt: event.endsAt?.toISOString() ?? null,
    timeZone: event.timeZone,
    location: event.location,
    rsvpDeadline: event.rsvpDeadline?.toISOString() ?? null,
    maxGuestsPerRsvp: event.maxGuestsPerRsvp,
    themeColor: event.themeColor,
    // Sanitized when saved; safe to render as is (ADR-014).
    descriptionHtml: event.descriptionHtml,
    descriptionJson: event.descriptionJson,
    // Where to fetch the image, never its storage key.
    flyerUrl: event.flyerObjectKey
      ? `/api/v1/events/${event.id}/flyer?v=${flyerVersion(event.flyerObjectKey)}`
      : null,
    publicInviteToken: event.publicInviteToken,
    // The general link to share (ADR-007); null until the event is published.
    inviteUrl: event.publicInviteToken
      ? `${new URL(env().APP_URL).origin}/i/${event.publicInviteToken}`
      : null,
    publishedAt: event.publishedAt?.toISOString() ?? null,
    cancelledAt: event.cancelledAt?.toISOString() ?? null,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

/** True when the id can't be an event id, so there's no point asking. */
const isEventId = (id: string) => z.uuid().safeParse(id).success;

/**
 * Loads an event the caller may act on, or throws 404. The owner may; so may
 * an ADMIN (ADR-003). Collaborators join in ticket 42.
 */
export async function loadEventFor(user: AuthUser, id: string) {
  const event = isEventId(id) ? await findActiveEvent(db(), id) : undefined;
  const owned = requireOwner(
    user,
    event ? { ...event, ownerId: event.ownerUserId } : null,
    { alsoAllow: ["ADMIN"] },
  );
  return owned;
}

type DescriptionInput =
  | Pick<CreateEventInput, "descriptionHtml" | "descriptionJson">
  | {
      descriptionHtml?: string | null;
      descriptionJson?: Record<string, unknown> | null;
    };

/**
 * Cleans the description in `input` (if it has one) and returns the columns to
 * store. Sanitizing happens here, on the server, whatever the browser sent.
 * An empty description is stored as none.
 */
export function prepareDescription(input: DescriptionInput): {
  descriptionHtml?: string | null;
  descriptionJson?: Record<string, unknown> | null;
} {
  if (input.descriptionHtml === undefined) return {};
  if (input.descriptionHtml === null || input.descriptionJson === null) {
    return { descriptionHtml: null, descriptionJson: null };
  }
  const html = sanitizeDescriptionHtml(input.descriptionHtml);
  const text = descriptionText(html);
  if (text.length === 0)
    return { descriptionHtml: null, descriptionJson: null };
  if (
    text.length > DESCRIPTION_TEXT_MAX ||
    html.length > DESCRIPTION_HTML_MAX
  ) {
    throw new ApiError(422, "validation", "Some fields are invalid.", {
      descriptionHtml: [
        `The description is too long. Use at most ${DESCRIPTION_TEXT_MAX.toLocaleString("en-US")} characters.`,
      ],
    });
  }
  return {
    descriptionHtml: html,
    descriptionJson: sanitizeDescriptionJson(input.descriptionJson),
  };
}

export async function createEventFor(
  user: AuthUser,
  input: CreateEventInput,
  ip?: string,
) {
  return db().transaction(async (tx) => {
    const [event] = await tx
      .insert(events)
      .values({
        ...input,
        ...prepareDescription(input),
        ownerUserId: user.id,
      })
      .returning();
    await audit(
      tx,
      user,
      "event.created",
      { type: "event", id: event!.id },
      {},
      ip,
    );
    return event!;
  });
}

/**
 * Narrows to an effective status. Published events that have ended count as
 * COMPLETED, so the filter has to know about them (lifecycle.ts).
 */
function statusCondition(status: EventRow["status"], now: Date): SQL {
  const ended = sql`coalesce(${events.endsAt}, ${events.startsAt} + make_interval(hours => ${DEFAULT_DURATION_HOURS})) <= ${now.toISOString()}::timestamptz`;
  switch (status) {
    case "PUBLISHED":
      return and(
        eq(events.status, "PUBLISHED"),
        sql`not coalesce(${ended}, false)`,
      )!;
    case "COMPLETED":
      return or(
        eq(events.status, "COMPLETED"),
        and(eq(events.status, "PUBLISHED"), sql`coalesce(${ended}, false)`),
      )!;
    default:
      return eq(events.status, status);
  }
}

export async function listEventsFor(
  user: AuthUser,
  query: {
    status?: EventRow["status"];
    sort?: "updated" | "start";
    limit: number;
    offset: number;
  },
  now: Date,
) {
  const conditions: (SQL | undefined)[] = [
    eq(events.ownerUserId, user.id),
    query.status ? statusCondition(query.status, now) : undefined,
  ];
  const order =
    query.sort === "start"
      ? [
          // Undated drafts last, then what is still ahead (soonest first),
          // then what is past (most recent first).
          sql`${events.startsAt} is null`,
          sql`${events.startsAt} < ${now.toISOString()}::timestamptz`,
          sql`case when ${events.startsAt} >= ${now.toISOString()}::timestamptz then ${events.startsAt} end asc`,
          sql`case when ${events.startsAt} < ${now.toISOString()}::timestamptz then ${events.startsAt} end desc`,
          desc(events.id),
        ]
      : [desc(events.updatedAt), desc(events.id)];
  return activeEvents(db(), ...conditions)
    .orderBy(...order)
    .limit(query.limit)
    .offset(query.offset);
}

export async function updateEventFor(
  user: AuthUser,
  id: string,
  changes: UpdateEventInput,
  ip?: string,
) {
  const current = await loadEventFor(user, id);

  const description = prepareDescription(changes);
  const merged = { ...current, ...changes };
  const errors = eventDateErrors(merged);
  // Once an event leaves DRAFT it must keep its start and time zone.
  if (current.status !== "DRAFT") {
    if (merged.startsAt === null) {
      errors.startsAt = ["An event that isn't a draft needs a start time."];
    }
    if (merged.timeZone === null) {
      errors.timeZone = ["An event that isn't a draft needs a time zone."];
    }
  }
  if (Object.keys(errors).length > 0) {
    throw new ApiError(422, "validation", "Some fields are invalid.", errors);
  }

  return db().transaction(async (tx) => {
    // The ownership condition is in the query as well as the check above.
    const [event] = await tx
      .update(events)
      .set({ ...changes, ...description })
      .where(
        and(
          eq(events.id, current.id),
          notDeleted(),
          eq(events.ownerUserId, current.ownerUserId),
        ),
      )
      .returning();
    if (!event) throw notFound();
    await audit(
      tx,
      user,
      "event.updated",
      { type: "event", id: event.id },
      {
        // Names of the fields, never their values.
        fields: Object.keys(changes).sort(),
        ...(current.ownerUserId === user.id ? {} : { asAdmin: true }),
      },
      ip,
    );
    return event;
  });
}

/** Soft delete (ADR-008): the event drops out of every default query. */
export async function deleteEventFor(
  user: AuthUser,
  id: string,
  now: Date,
  ip?: string,
) {
  const current = await loadEventFor(user, id);
  await db().transaction(async (tx) => {
    const [event] = await tx
      .update(events)
      .set({ deletedAt: now })
      .where(and(eq(events.id, current.id), notDeleted()))
      .returning({ id: events.id });
    if (!event) throw notFound();
    await audit(
      tx,
      user,
      "event.deleted",
      { type: "event", id: event.id },
      current.ownerUserId === user.id ? {} : { asAdmin: true },
      ip,
    );
  });
}

// The default way to read events: soft-deleted ones (ADR-008) are left out.
// Use these instead of querying `events` directly, so a deleted event can't
// reappear in a list or behind a link. The only code that should touch
// deleted events is the delete, restore and purge jobs (tickets 15 and 50),
// and it should say so with `includeDeleted`.
import { and, eq, isNull, type SQL } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { events } from "@/server/db/schema";

/** The condition that leaves deleted events out. */
export const notDeleted = () => isNull(events.deletedAt);

/** Events that aren't deleted, optionally narrowed by more conditions. */
export function activeEvents(
  database: Pick<Database, "select">,
  ...conditions: (SQL | undefined)[]
) {
  return database
    .select()
    .from(events)
    .where(and(notDeleted(), ...conditions));
}

/** One event by id, or undefined when it doesn't exist or was deleted. */
export async function findActiveEvent(
  database: Pick<Database, "select">,
  eventId: string,
) {
  const [event] = await activeEvents(database, eq(events.id, eventId)).limit(1);
  return event;
}

/** Only for the delete, restore and purge jobs. */
export function includeDeleted(
  database: Pick<Database, "select">,
  ...conditions: (SQL | undefined)[]
) {
  return database
    .select()
    .from(events)
    .where(and(...conditions));
}

/**
 * An event by its public invite token, or undefined when the token is
 * unknown or the event was deleted. The invite pages (tickets 20 onwards)
 * use this, so a deleted event's link stops working (ADR-008).
 */
export async function findActiveEventByToken(
  database: Pick<Database, "select">,
  token: string,
) {
  const [event] = await activeEvents(
    database,
    eq(events.publicInviteToken, token),
  ).limit(1);
  return event;
}

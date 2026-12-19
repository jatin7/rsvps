import { createEventSchema, listEventsQuerySchema } from "@/lib/event-schemas";
import { withUser } from "@/server/auth/guard";
import {
  createEventFor,
  listEventsFor,
  serializeEvent,
} from "@/server/events/service";
import { clientIp } from "@/server/http/client-ip";
import { enforce } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";

const noStore = { "Cache-Control": "no-store" };

/** GET /api/v1/events: the caller's own events, newest change first. */
export const GET = withUser(async (request, { user, now }) => {
  const query = listEventsQuerySchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const rows = await listEventsFor(user, query, now);
  return Response.json(
    { events: rows.map((row) => serializeEvent(row, now)) },
    { headers: noStore },
  );
});

/**
 * POST /api/v1/events { title, ... }. Only the title is required: the event
 * is saved as a draft. 422 with per-field messages when something is wrong.
 */
export const POST = withUser(async (request, { user, now }) => {
  const input = createEventSchema.parse(await request.json().catch(() => null));
  await enforce(RULES.eventCreate, user.id, now);
  const event = await createEventFor(user, input, clientIp(request));
  return Response.json(
    { event: serializeEvent(event, now) },
    {
      status: 201,
      headers: { ...noStore, Location: `/api/v1/events/${event.id}` },
    },
  );
});

import { updateEventSchema } from "@/lib/event-schemas";
import { withUser } from "@/server/auth/guard";
import {
  deleteEventFor,
  loadEventFor,
  serializeEvent,
  updateEventFor,
} from "@/server/events/service";
import { clientIp } from "@/server/http/client-ip";

type Context = { params: Promise<{ id: string }> };
const noStore = { "Cache-Control": "no-store" };

/** GET /api/v1/events/:id. 404 unless the caller owns it (or is an admin). */
export const GET = withUser<Context>(
  async (_request, { user, params, now }) => {
    const event = await loadEventFor(user, (await params).id);
    return Response.json(
      { event: serializeEvent(event, now) },
      { headers: noStore },
    );
  },
);

/** PATCH /api/v1/events/:id: change some fields; `null` clears one. */
export const PATCH = withUser<Context>(
  async (request, { user, params, now }) => {
    const changes = updateEventSchema.parse(
      await request.json().catch(() => null),
    );
    const event = await updateEventFor(
      user,
      (await params).id,
      changes,
      clientIp(request),
    );
    return Response.json(
      { event: serializeEvent(event, now) },
      { headers: noStore },
    );
  },
);

/** DELETE /api/v1/events/:id: soft delete, audited. 204. */
export const DELETE = withUser<Context>(
  async (request, { user, params, now }) => {
    await deleteEventFor(user, (await params).id, now, clientIp(request));
    return new Response(null, { status: 204, headers: noStore });
  },
);

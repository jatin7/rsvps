import { withUser } from "@/server/auth/guard";
import { cancelEventFor } from "@/server/events/lifecycle-service";
import { serializeEvent } from "@/server/events/service";
import { clientIp } from "@/server/http/client-ip";

type Context = { params: Promise<{ id: string }> };

/**
 * POST /api/v1/events/:id/cancel. A published event becomes CANCELLED: the
 * invite page says so, and new responses and automated reminders stop
 * (src/server/events/lifecycle.ts). 409 if the event isn't published.
 */
export const POST = withUser<Context>(
  async (request, { user, params, now }) => {
    const event = await cancelEventFor(
      user,
      (await params).id,
      now,
      clientIp(request),
    );
    return Response.json(
      { event: serializeEvent(event, now) },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);

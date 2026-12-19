import { withUser } from "@/server/auth/guard";
import { publishEventFor } from "@/server/events/lifecycle-service";
import { serializeEvent } from "@/server/events/service";
import { clientIp } from "@/server/http/client-ip";

type Context = { params: Promise<{ id: string }> };

/**
 * POST /api/v1/events/:id/publish. A draft with a title, a start time in the
 * future and a time zone becomes PUBLISHED and gets its invite link. 422 lists
 * what is missing; 409 if the event isn't a draft.
 */
export const POST = withUser<Context>(
  async (request, { user, params, now }) => {
    const event = await publishEventFor(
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

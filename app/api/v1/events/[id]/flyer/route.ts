import { withUser } from "@/server/auth/guard";
import { processFlyer } from "@/server/events/flyer";
import {
  FLYER_BODY_LIMIT,
  readBodyLimited,
  readFlyer,
  removeFlyerFor,
  setFlyerFor,
} from "@/server/events/flyer-service";
import { loadEventFor, serializeEvent } from "@/server/events/service";
import { FLYER_MESSAGES } from "@/lib/flyer";
import { ApiError, notFound } from "@/server/http/errors";
import { clientIp } from "@/server/http/client-ip";
import { enforce } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";

type Context = { params: Promise<{ id: string }> };
const noStore = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/events/:id/flyer: the image, for the event's owner (or an
 * admin). Public guests get it through the published invite page instead.
 * The address changes (`?v=`) whenever the image does, so it can be cached
 * privately for a long time.
 */
export const GET = withUser<Context>(async (request, { user, params }) => {
  const event = await loadEventFor(user, (await params).id);
  const flyer = await readFlyer(event);
  if (!flyer) throw notFound("This event has no flyer.");

  const etag = `"${flyer.version}"`;
  const headers = {
    ETag: etag,
    "Cache-Control": "private, no-cache",
    "X-Content-Type-Options": "nosniff",
    // If it were ever opened as a page, it could do nothing.
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(new Uint8Array(flyer.bytes), {
    headers: {
      ...headers,
      "Content-Type": flyer.contentType,
      "Content-Length": String(flyer.bytes.length),
      "Content-Disposition": "inline",
    },
  });
});

/**
 * PUT /api/v1/events/:id/flyer, multipart/form-data with the image in the
 * field `flyer`. Replaces any earlier flyer. The server checks and re-encodes
 * the image (src/server/events/flyer.ts); 422 (or 413 for size) with a
 * message under `fields.flyer` when it won't do.
 */
export const PUT = withUser<Context>(async (request, { user, params, now }) => {
  const event = await loadEventFor(user, (await params).id);
  await enforce(RULES.flyerUpload, user.id, now);

  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    throw new ApiError(422, "validation", FLYER_MESSAGES.missing, {
      flyer: [FLYER_MESSAGES.missing],
    });
  }
  const body = await readBodyLimited(request, FLYER_BODY_LIMIT);
  const form = await new Response(new Uint8Array(body), {
    headers: { "content-type": contentType },
  })
    .formData()
    .catch(() => null);
  const file = form?.get("flyer");
  if (!(file instanceof File)) {
    throw new ApiError(422, "validation", FLYER_MESSAGES.missing, {
      flyer: [FLYER_MESSAGES.missing],
    });
  }

  const processed = await processFlyer(Buffer.from(await file.arrayBuffer()), {
    type: file.type,
    name: file.name,
  });
  await setFlyerFor(user, event, processed, clientIp(request));
  const updated = await loadEventFor(user, event.id);
  return Response.json(
    { event: serializeEvent(updated, now) },
    { headers: noStore },
  );
});

/** DELETE /api/v1/events/:id/flyer: removes the flyer. 204, also when there was none. */
export const DELETE = withUser<Context>(async (request, { user, params }) => {
  const event = await loadEventFor(user, (await params).id);
  await removeFlyerFor(user, event, clientIp(request));
  return new Response(null, { status: 204, headers: noStore });
});

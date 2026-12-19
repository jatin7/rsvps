// Attaching, removing and reading a flyer. The image's bytes live in storage
// (ADR-017); the event row holds only its random key.
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { FLYER_MAX_BYTES } from "@/lib/flyer";
import type { AuthUser } from "@/server/auth/session";
import { audit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { events } from "@/server/db/schema";
import { ApiError, notFound } from "@/server/http/errors";
import { storage } from "@/server/storage";
import { FLYER_CONTENT_TYPE, newFlyerKey, type ProcessedFlyer } from "./flyer";
import { notDeleted } from "./scope";
import type { loadEventFor } from "./service";

type EventRow = Awaited<ReturnType<typeof loadEventFor>>;

/** Something that changes with the image, so a browser fetches a new one. */
export function flyerVersion(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

/** Deleting the old file is housekeeping: a failure is logged, not shown. */
async function discard(key: string | null | undefined) {
  if (!key) return;
  try {
    await storage().delete(key);
  } catch (error) {
    console.error("Could not delete a flyer file", error);
  }
}

export async function setFlyerFor(
  user: AuthUser,
  event: EventRow,
  flyer: ProcessedFlyer,
  ip?: string,
) {
  const key = newFlyerKey(flyer.extension);
  await storage().put(key, flyer.bytes);
  try {
    await db().transaction(async (tx) => {
      const [row] = await tx
        .update(events)
        .set({ flyerObjectKey: key })
        .where(and(eq(events.id, event.id), notDeleted()))
        .returning({ id: events.id });
      if (!row) throw notFound();
      await audit(
        tx,
        user,
        "event.updated",
        { type: "event", id: event.id },
        {
          fields: ["flyer"],
          ...(event.ownerUserId === user.id ? {} : { asAdmin: true }),
        },
        ip,
      );
    });
  } catch (error) {
    await discard(key);
    throw error;
  }
  await discard(event.flyerObjectKey);
  return key;
}

export async function removeFlyerFor(
  user: AuthUser,
  event: EventRow,
  ip?: string,
) {
  if (!event.flyerObjectKey) return;
  await db().transaction(async (tx) => {
    const [row] = await tx
      .update(events)
      .set({ flyerObjectKey: null })
      .where(and(eq(events.id, event.id), notDeleted()))
      .returning({ id: events.id });
    if (!row) throw notFound();
    await audit(
      tx,
      user,
      "event.updated",
      { type: "event", id: event.id },
      {
        fields: ["flyer"],
        removed: true,
        ...(event.ownerUserId === user.id ? {} : { asAdmin: true }),
      },
      ip,
    );
  });
  await discard(event.flyerObjectKey);
}

/** The stored image for an event row, or null when there isn't one. */
export async function readFlyer(event: { flyerObjectKey: string | null }) {
  if (!event.flyerObjectKey) return null;
  const bytes = await storage().get(event.flyerObjectKey);
  if (!bytes) return null;
  const extension = event.flyerObjectKey.split(".").pop()!;
  return {
    bytes,
    contentType: FLYER_CONTENT_TYPE[extension] ?? "application/octet-stream",
    version: flyerVersion(event.flyerObjectKey),
  };
}

/**
 * The request body as bytes, never reading more than `limit`. A client that
 * lies about (or leaves out) the size can't make the server buffer a huge
 * upload.
 */
export async function readBodyLimited(
  request: Request,
  limit: number,
): Promise<Buffer> {
  const tooBig = () =>
    new ApiError(
      413,
      "payload_too_large",
      "The image is larger than 5 MB. Choose a smaller one.",
      { flyer: ["The image is larger than 5 MB. Choose a smaller one."] },
    );
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) throw tooBig();
  if (!request.body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** The multipart framing around the file adds a little to its size. */
export const FLYER_BODY_LIMIT = FLYER_MAX_BYTES + 64 * 1024;

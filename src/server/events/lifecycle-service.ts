// Publishing and cancelling (ticket 19).
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { AuthUser } from "@/server/auth/session";
import { audit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { events } from "@/server/db/schema";
import { ApiError, notFound } from "@/server/http/errors";
import { effectiveStatus, invalidTransition } from "./lifecycle";
import { notDeleted } from "./scope";
import { loadEventFor } from "./service";

/**
 * A new invite token: 192 random bits from the operating system's CSPRNG,
 * as 32 URL-safe characters. It has no event id, owner, date or anything else
 * in it, so the link says nothing about the event and can't be guessed or
 * counted up to (ADR-007).
 */
export function newInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

/** What a draft still needs before it can be published: field -> message. */
export function publishProblems(
  event: { title: string; startsAt: Date | null; timeZone: string | null },
  now: Date,
): Record<string, string[]> {
  const problems: Record<string, string[]> = {};
  if (event.title.trim() === "") {
    problems.title = ["Add a title before publishing."];
  }
  if (event.startsAt === null) {
    problems.startsAt = ["Add a start time before publishing."];
  } else if (event.startsAt.getTime() <= now.getTime()) {
    problems.startsAt = [
      "The start time is in the past. Choose a time that hasn't happened yet.",
    ];
  }
  if (event.timeZone === null || event.timeZone.trim() === "") {
    problems.timeZone = ["Choose a time zone before publishing."];
  }
  return problems;
}

export async function publishEventFor(
  user: AuthUser,
  id: string,
  now: Date,
  ip?: string,
) {
  const current = await loadEventFor(user, id);
  const status = effectiveStatus(current, now);
  if (status !== "DRAFT") throw invalidTransition("publish", status);

  const problems = publishProblems(current, now);
  if (Object.keys(problems).length > 0) {
    throw new ApiError(
      422,
      "validation",
      "This event can't be published yet. Fix the problems listed and try again.",
      problems,
    );
  }

  return db().transaction(async (tx) => {
    // Only a draft moves: if two requests race, one of them finds no draft.
    const [event] = await tx
      .update(events)
      .set({
        status: "PUBLISHED",
        publishedAt: now,
        publicInviteToken: newInviteToken(),
      })
      .where(
        and(
          eq(events.id, current.id),
          eq(events.status, "DRAFT"),
          notDeleted(),
        ),
      )
      .returning();
    if (!event) {
      const latest = await loadEventFor(user, id).catch(() => null);
      if (!latest) throw notFound();
      throw invalidTransition("publish", effectiveStatus(latest, now));
    }
    await audit(
      tx,
      user,
      "event.published",
      { type: "event", id: event.id },
      current.ownerUserId === user.id ? {} : { asAdmin: true },
      ip,
    );
    return event;
  });
}

export async function cancelEventFor(
  user: AuthUser,
  id: string,
  now: Date,
  ip?: string,
) {
  const current = await loadEventFor(user, id);
  const status = effectiveStatus(current, now);
  if (status !== "PUBLISHED") throw invalidTransition("cancel", status);

  return db().transaction(async (tx) => {
    const [event] = await tx
      .update(events)
      .set({ status: "CANCELLED", cancelledAt: now })
      .where(
        and(
          eq(events.id, current.id),
          eq(events.status, "PUBLISHED"),
          notDeleted(),
        ),
      )
      .returning();
    if (!event) {
      const latest = await loadEventFor(user, id).catch(() => null);
      if (!latest) throw notFound();
      throw invalidTransition("cancel", effectiveStatus(latest, now));
    }
    await audit(
      tx,
      user,
      "event.cancelled",
      { type: "event", id: event.id },
      current.ownerUserId === user.id ? {} : { asAdmin: true },
      ip,
    );
    return event;
  });
}

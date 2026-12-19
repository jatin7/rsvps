// What state an event is in, and what that allows (ticket 19). Pure rules, no
// database, so the invite pages, the RSVP endpoints and the reminder job
// (tickets 27, 28, 38) all ask the same questions of the same code.
import { ApiError } from "@/server/http/errors";

export type EventStatus = "DRAFT" | "PUBLISHED" | "CANCELLED" | "COMPLETED";

/** How long an event with a start but no end time is taken to last. */
export const DEFAULT_DURATION_HOURS = 4;
const HOUR = 60 * 60 * 1000;

interface Timed {
  status: EventStatus;
  startsAt: Date | null;
  endsAt: Date | null;
}

/** When the event is over: its end time, or a few hours after its start. */
export function eventEndsAt(event: Pick<Timed, "startsAt" | "endsAt">) {
  if (event.endsAt) return event.endsAt;
  if (event.startsAt) {
    return new Date(event.startsAt.getTime() + DEFAULT_DURATION_HOURS * HOUR);
  }
  return null;
}

/**
 * The status to show. A published event whose time has passed is COMPLETED.
 * That is worked out when it is read, not stored, so nothing has to run at the
 * right moment and a changed end time takes effect at once.
 */
export function effectiveStatus(event: Timed, now: Date): EventStatus {
  if (event.status !== "PUBLISHED") return event.status;
  const ends = eventEndsAt(event);
  return ends !== null && ends.getTime() <= now.getTime()
    ? "COMPLETED"
    : "PUBLISHED";
}

/** Whether guests may send or change a response (tickets 27, 28). */
export function acceptsResponses(event: Timed, now: Date): boolean {
  return effectiveStatus(event, now) === "PUBLISHED";
}

/**
 * Whether automated reminders may go out for this event (ticket 38). Check it
 * just before each send, not only when scheduling: an event cancelled after
 * the reminder was queued must send nothing (ADR-009).
 */
export function allowsReminders(event: Timed, now: Date): boolean {
  return effectiveStatus(event, now) === "PUBLISHED";
}

/** Throws the 409 an RSVP or invitation gets when the event can't take one. */
export function assertAcceptsResponses(event: Timed, now: Date): void {
  switch (effectiveStatus(event, now)) {
    case "PUBLISHED":
      return;
    case "CANCELLED":
      throw new ApiError(409, "conflict", "This event has been cancelled.");
    case "COMPLETED":
      throw new ApiError(409, "conflict", "This event is over.");
    case "DRAFT":
      throw new ApiError(409, "conflict", "This event isn't open yet.");
  }
}

/** The 409 for a move the event's state doesn't allow. */
export function invalidTransition(
  action: "publish" | "cancel",
  status: EventStatus,
): ApiError {
  const reasons: Record<EventStatus, string> = {
    DRAFT: "It is still a draft.",
    PUBLISHED: "It is already published.",
    CANCELLED: "It has been cancelled.",
    COMPLETED: "It is over.",
  };
  const verb = action === "publish" ? "published" : "cancelled";
  return new ApiError(
    409,
    "conflict",
    `This event can't be ${verb}. ${reasons[status]}`,
  );
}

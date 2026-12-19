// The event form's own rules. Hosts type local times as text; this turns
// them into the instants the API wants, and checks what it can before the
// server does (ADR-012: the server stays the authority).
import {
  DESCRIPTION_TEXT_LIMIT,
  eventDateErrors,
  eventFields,
  type CreateEventInput,
} from "./event-schemas";
import { instantToWallTime, wallTimeToInstant } from "./zoned-time";

export interface EventFormValues {
  title: string;
  /** "2027-06-01T18:00": wall-clock time in `timeZone`. */
  startsAt: string;
  endsAt: string;
  timeZone: string;
  location: string;
  rsvpDeadline: string;
  /** Digits as typed; empty for no limit. */
  maxGuestsPerRsvp: string;
  /** "#RRGGBB", or empty for the default look. */
  themeColor: string;
  /** The editor's HTML; "" when there is no description. */
  descriptionHtml: string;
  /** The editor's document, kept so it opens the same next time. */
  descriptionJson: Record<string, unknown> | null;
}

/** The words in editor HTML, roughly: enough to count against the limit. */
export function htmlText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();
}

export const EVENT_FORM_FIELDS = [
  "title",
  "startsAt",
  "endsAt",
  "timeZone",
  "location",
  "rsvpDeadline",
  "maxGuestsPerRsvp",
  "themeColor",
  "descriptionHtml",
] as const satisfies readonly (keyof EventFormValues)[];

/**
 * "draft" needs only a title. "save" also needs a start and a time zone,
 * because that is what a published event must have (ticket 19).
 */
export type SaveMode = "draft" | "save";

export type FormErrors = Partial<Record<keyof EventFormValues, string>>;

type Parsed = {
  startsAt?: Date;
  endsAt?: Date;
  rsvpDeadline?: Date;
  maxGuestsPerRsvp?: number;
};

export function validateEventForm(
  values: EventFormValues,
  mode: SaveMode,
): { errors: FormErrors; parsed: Parsed } {
  const errors: FormErrors = {};
  const parsed: Parsed = {};
  const fail = (field: keyof EventFormValues, message?: string) => {
    errors[field] ??= message;
  };
  const firstIssue = (result: {
    success: boolean;
    error?: { issues: { message: string }[] };
  }) => result.error?.issues[0]?.message;

  const title = eventFields.title.safeParse(values.title);
  if (!title.success) {
    fail(
      "title",
      values.title.trim() === "" ? "Enter a title." : firstIssue(title),
    );
  }

  const timeZone = values.timeZone.trim();
  const timesGiven = [values.startsAt, values.endsAt, values.rsvpDeadline].some(
    (v) => v.trim() !== "",
  );
  const zone = eventFields.timeZone.safeParse(timeZone);
  if (!zone.success && (mode === "save" || timesGiven || timeZone !== "")) {
    fail(
      "timeZone",
      timeZone === "" ? "Choose a time zone." : firstIssue(zone),
    );
  }

  const when = (
    field: "startsAt" | "endsAt" | "rsvpDeadline",
    label: string,
  ) => {
    const text = values[field].trim();
    if (text === "") return;
    if (!zone.success) return;
    const instant = wallTimeToInstant(text, timeZone);
    if (!instant) fail(field, `Enter a ${label} date and time.`);
    else parsed[field] = instant;
  };
  when("startsAt", "start");
  when("endsAt", "end");
  when("rsvpDeadline", "deadline");
  if (mode === "save" && values.startsAt.trim() === "") {
    fail("startsAt", "Enter when the event starts.");
  }
  for (const [field, message] of Object.entries(eventDateErrors(parsed))) {
    fail(field as keyof EventFormValues, message[0]);
  }

  const location = eventFields.location.safeParse(values.location);
  if (!location.success) fail("location", firstIssue(location));

  if (values.maxGuestsPerRsvp.trim() !== "") {
    const n = Number(values.maxGuestsPerRsvp);
    const guests = eventFields.maxGuestsPerRsvp.safeParse(n);
    if (!guests.success) {
      fail(
        "maxGuestsPerRsvp",
        Number.isFinite(n) ? firstIssue(guests) : "Enter a number.",
      );
    } else parsed.maxGuestsPerRsvp = n;
  }

  if (values.themeColor.trim() !== "") {
    const colour = eventFields.themeColor.safeParse(values.themeColor.trim());
    if (!colour.success) fail("themeColor", firstIssue(colour));
  }

  if (htmlText(values.descriptionHtml).length > DESCRIPTION_TEXT_LIMIT) {
    fail(
      "descriptionHtml",
      `The description is too long. Use at most ${DESCRIPTION_TEXT_LIMIT.toLocaleString("en-US")} characters.`,
    );
  }

  return { errors, parsed };
}

/** Whether there are any words (an empty editor still has "<p></p>"). */
function hasDescription(values: EventFormValues): boolean {
  return (
    values.descriptionJson !== null && htmlText(values.descriptionHtml) !== ""
  );
}

/** The body for POST /api/v1/events: only what was filled in. */
export function toCreatePayload(
  values: EventFormValues,
  parsed: Parsed,
): CreateEventInput {
  const payload: Record<string, unknown> = { title: values.title.trim() };
  if (parsed.startsAt) payload.startsAt = parsed.startsAt.toISOString();
  if (parsed.endsAt) payload.endsAt = parsed.endsAt.toISOString();
  if (parsed.rsvpDeadline) {
    payload.rsvpDeadline = parsed.rsvpDeadline.toISOString();
  }
  if (values.timeZone.trim()) payload.timeZone = values.timeZone.trim();
  if (values.location.trim()) payload.location = values.location.trim();
  if (parsed.maxGuestsPerRsvp !== undefined) {
    payload.maxGuestsPerRsvp = parsed.maxGuestsPerRsvp;
  }
  if (values.themeColor.trim()) payload.themeColor = values.themeColor.trim();
  if (hasDescription(values)) {
    payload.descriptionHtml = values.descriptionHtml;
    payload.descriptionJson = values.descriptionJson;
  }
  return payload as CreateEventInput;
}

/** The body for PATCH: every field, empty ones as null so they clear. */
export function toUpdatePayload(values: EventFormValues, parsed: Parsed) {
  return {
    title: values.title.trim(),
    startsAt: parsed.startsAt?.toISOString() ?? null,
    endsAt: parsed.endsAt?.toISOString() ?? null,
    rsvpDeadline: parsed.rsvpDeadline?.toISOString() ?? null,
    timeZone: values.timeZone.trim() || null,
    location: values.location.trim() || null,
    maxGuestsPerRsvp: parsed.maxGuestsPerRsvp ?? null,
    themeColor: values.themeColor.trim() || null,
    descriptionHtml: hasDescription(values) ? values.descriptionHtml : null,
    descriptionJson: hasDescription(values) ? values.descriptionJson : null,
  };
}

/** What the API returns for an event, as form values. */
export function eventToFormValues(
  event: {
    title: string;
    startsAt: string | null;
    endsAt: string | null;
    timeZone: string | null;
    location: string | null;
    rsvpDeadline: string | null;
    maxGuestsPerRsvp: number | null;
    themeColor: string | null;
    descriptionHtml?: string | null;
    descriptionJson?: Record<string, unknown> | null;
  },
  fallbackZone: string,
): EventFormValues {
  const timeZone = event.timeZone ?? fallbackZone;
  const wall = (iso: string | null) =>
    iso ? instantToWallTime(new Date(iso), timeZone) : "";
  return {
    title: event.title,
    startsAt: wall(event.startsAt),
    endsAt: wall(event.endsAt),
    timeZone,
    location: event.location ?? "",
    rsvpDeadline: wall(event.rsvpDeadline),
    maxGuestsPerRsvp: event.maxGuestsPerRsvp?.toString() ?? "",
    themeColor: event.themeColor ?? "",
    descriptionHtml: event.descriptionHtml ?? "",
    descriptionJson: event.descriptionJson ?? null,
  };
}

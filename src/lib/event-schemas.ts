// Event rules shared by the API and, later, the event form (ADR-012). The
// server is the authority; the form only gives early feedback.
import { z } from "zod";
import { isValidTimeZone } from "./time-zone";

export const TITLE_MAX = 200;
export const LOCATION_MAX = 300;
export const MAX_GUESTS_LIMIT = 1000;
/** What the server will even look at; it then cleans and limits it again. */
export const DESCRIPTION_HTML_INPUT_MAX = 100_000;
export const DESCRIPTION_JSON_INPUT_MAX = 200_000;
export const DESCRIPTION_TEXT_LIMIT = 10_000;

const instant = z.iso
  .datetime({
    offset: true,
    error: "Enter a date and time, like 2027-06-01T18:00:00-05:00.",
  })
  .transform((value) => new Date(value));

/** The single-field rules, for forms that validate field by field. */
export const eventFields = {
  title: z
    .string()
    .trim()
    .min(1, "Enter a title.")
    .max(TITLE_MAX, `Use at most ${TITLE_MAX} characters.`),
  startsAt: instant,
  endsAt: instant,
  timeZone: z
    .string()
    .refine(isValidTimeZone, "Choose a time zone, like America/Chicago."),
  location: z
    .string()
    .trim()
    .max(LOCATION_MAX, `Use at most ${LOCATION_MAX} characters.`),
  rsvpDeadline: instant,
  maxGuestsPerRsvp: z
    .number()
    .int("Enter a whole number.")
    .min(1, "At least 1.")
    .max(MAX_GUESTS_LIMIT, `At most ${MAX_GUESTS_LIMIT}.`),
  themeColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Use a colour like #1A2B3C."),
  // The editor's HTML and its own document. The server sanitizes the HTML
  // and cleans the document before storing either (ADR-014).
  descriptionHtml: z
    .string()
    .max(DESCRIPTION_HTML_INPUT_MAX, "The description is too long."),
  descriptionJson: z
    .record(z.string(), z.unknown())
    .refine(
      (doc) => JSON.stringify(doc).length <= DESCRIPTION_JSON_INPUT_MAX,
      "The description is too long.",
    ),
};

const descriptionTogether = (value: {
  descriptionHtml?: unknown;
  descriptionJson?: unknown;
}) =>
  (value.descriptionHtml === undefined) ===
  (value.descriptionJson === undefined);
const descriptionTogetherIssue = {
  message: "Send descriptionHtml and descriptionJson together.",
  path: ["descriptionJson"],
};

interface Dates {
  startsAt?: Date | null;
  endsAt?: Date | null;
  rsvpDeadline?: Date | null;
}

/** Cross-field date rules, as field errors. Skips what isn't set. */
export function eventDateErrors({
  startsAt,
  endsAt,
  rsvpDeadline,
}: Dates): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  if (startsAt && endsAt && endsAt < startsAt) {
    errors.endsAt = ["The end can't be before the start."];
  }
  if (startsAt && rsvpDeadline && rsvpDeadline > startsAt) {
    errors.rsvpDeadline = [
      "The RSVP deadline must be before the event starts.",
    ];
  }
  return errors;
}

function checkDates(value: Dates, ctx: z.RefinementCtx) {
  for (const [path, messages] of Object.entries(eventDateErrors(value))) {
    for (const message of messages) {
      ctx.addIssue({ code: "custom", path: [path], message });
    }
  }
}

/**
 * A new event. Only the title is required: a draft can be saved as soon as it
 * has a name, and publishing checks the rest (ticket 19). Unknown fields are
 * refused, so nobody can set `status` or `ownerUserId` through here.
 */
export const createEventSchema = z
  .strictObject({
    title: eventFields.title,
    startsAt: eventFields.startsAt.optional(),
    endsAt: eventFields.endsAt.optional(),
    timeZone: eventFields.timeZone.optional(),
    location: eventFields.location.optional(),
    rsvpDeadline: eventFields.rsvpDeadline.optional(),
    maxGuestsPerRsvp: eventFields.maxGuestsPerRsvp.optional(),
    themeColor: eventFields.themeColor.optional(),
    descriptionHtml: eventFields.descriptionHtml.optional(),
    descriptionJson: eventFields.descriptionJson.optional(),
  })
  .refine(descriptionTogether, descriptionTogetherIssue)
  .superRefine(checkDates);

/**
 * Changes to an event. Send only what changes; `null` clears an optional
 * field. The server also checks the dates against what is already saved.
 */
export const updateEventSchema = z
  .strictObject({
    title: eventFields.title,
    startsAt: eventFields.startsAt.nullable(),
    endsAt: eventFields.endsAt.nullable(),
    timeZone: eventFields.timeZone.nullable(),
    location: eventFields.location.nullable(),
    rsvpDeadline: eventFields.rsvpDeadline.nullable(),
    maxGuestsPerRsvp: eventFields.maxGuestsPerRsvp.nullable(),
    themeColor: eventFields.themeColor.nullable(),
    descriptionHtml: eventFields.descriptionHtml.nullable(),
    descriptionJson: eventFields.descriptionJson.nullable(),
  })
  .partial()
  .refine(descriptionTogether, descriptionTogetherIssue)
  .superRefine(checkDates)
  .refine((value) => Object.keys(value).length > 0, {
    message: "Send at least one field to change.",
  });

export const listEventsQuerySchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"]).optional(),
  // "updated" (the default): the event changed most recently first.
  // "start": coming up soonest first, then past ones newest first, then
  // drafts with no start time yet (the "My events" page).
  sort: z.enum(["updated", "start"]).default("updated"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

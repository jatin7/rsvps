// Events and the people assigned to help run them (ticket 14).
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { id, instant, timestamps } from "./columns";
import { users } from "./identity";

export const eventStatus = pgEnum("event_status", [
  "DRAFT",
  "PUBLISHED",
  "CANCELLED",
  "COMPLETED",
]);

// Only MANAGER exists today (ADR-003). A new value needs a migration and a
// new ADR, which is the point of an enum.
export const collaboratorRole = pgEnum("collaborator_role", ["MANAGER"]);

export const events = pgTable(
  "event",
  {
    id: id(),
    // An owner with events can't be deleted by accident: the events must be
    // handled first (ticket 50 decides how account deletion treats them).
    ownerUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text().notNull(),
    // Required once the event leaves DRAFT (check below); a draft can be
    // saved with just a title.
    startsAt: instant(),
    endsAt: instant(),
    // IANA name such as "America/Chicago". The start time is a UTC instant;
    // this is the zone the host meant, used to show it the way they did.
    // Checked against the IANA database by the app (src/lib/time-zone.ts).
    timeZone: text(),
    location: text(),
    // Sanitized HTML for display, and the editor's own document it came from
    // (ADR-014). Never trust description_html that didn't pass the sanitizer.
    descriptionHtml: text(),
    descriptionJson: jsonb().$type<Record<string, unknown>>(),
    // The flyer's key in object storage, never a URL (ADR-001).
    flyerObjectKey: text(),
    themeColor: text(),
    rsvpDeadline: instant(),
    // Most people one RSVP may cover, the person replying included (ADR-006).
    // Null means the host hasn't set a limit.
    maxGuestsPerRsvp: integer(),
    status: eventStatus().notNull().default("DRAFT"),
    // The general event link, /i/{token} (ADR-007). Null until publish. The
    // link is public by design, so it is stored as is.
    publicInviteToken: text().unique("event_public_invite_token_key"),
    publishedAt: instant(),
    cancelledAt: instant(),
    // Soft delete (ADR-008). Read events through src/server/events/scope.ts,
    // which leaves deleted ones out.
    deletedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index("event_owner_user_id_idx").on(t.ownerUserId),
    index("event_status_idx").on(t.status),
    index("event_starts_at_idx").on(t.startsAt),
    check(
      "event_schedule_required_after_draft",
      sql`${t.status} = 'DRAFT' OR (${t.startsAt} IS NOT NULL AND ${t.timeZone} IS NOT NULL)`,
    ),
    check("event_ends_after_start", sql`${t.endsAt} >= ${t.startsAt}`),
    check("event_max_guests_positive", sql`${t.maxGuestsPerRsvp} >= 1`),
    check(
      "event_deadline_before_start",
      sql`${t.rsvpDeadline} <= ${t.startsAt}`,
    ),
    check("event_title_not_blank", sql`length(btrim(${t.title})) > 0`),
    check("event_time_zone_not_blank", sql`length(btrim(${t.timeZone})) > 0`),
    check("event_theme_color_hex", sql`${t.themeColor} ~ '^#[0-9A-Fa-f]{6}$'`),
  ],
);

// Who helps run an event besides its owner. A MANAGER sees and acts on only
// the events they are assigned to (ADR-003, ticket 42).
export const eventCollaborators = pgTable(
  "event_collaborator",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: collaboratorRole().notNull().default("MANAGER"),
    ...timestamps(),
  },
  (t) => [
    unique("event_collaborator_event_user_key").on(t.eventId, t.userId),
    index("event_collaborator_user_id_idx").on(t.userId),
  ],
);

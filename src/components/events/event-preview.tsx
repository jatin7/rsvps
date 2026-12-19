import { CalendarDays, MapPin, Users } from "lucide-react";
import type { CSSProperties } from "react";
import { readableTextColor } from "@/lib/color";
import { htmlText } from "@/lib/event-form";
import type { EventFormValues } from "@/lib/event-form";
import { eventFields } from "@/lib/event-schemas";
import { formatInZone, wallTimeToInstant } from "@/lib/zoned-time";
import { EventDescription } from "./event-description";

/**
 * How the invite page will look, live as the host types. The theme colour
 * becomes the page's accent through the design-token variables (docs/ui.md),
 * and the text on it is black or white, whichever reads better.
 */
export function EventPreview({
  values,
  flyerSrc = null,
}: {
  values: EventFormValues;
  flyerSrc?: string | null;
}) {
  const colour = eventFields.themeColor.safeParse(values.themeColor.trim());
  const accent = colour.success ? colour.data : undefined;
  const zone = values.timeZone.trim();
  const when = (text: string) => {
    const instant = zone ? wallTimeToInstant(text, zone) : null;
    return instant ? formatInZone(instant, zone) : null;
  };
  const starts = when(values.startsAt);
  const ends = when(values.endsAt);
  const deadline = when(values.rsvpDeadline);
  const guests = Number(values.maxGuestsPerRsvp);

  const style = accent
    ? ({
        "--primary": accent,
        "--primary-foreground": readableTextColor(accent),
      } as CSSProperties)
    : undefined;

  return (
    <section
      aria-label="Invite preview"
      className="border-border bg-background overflow-hidden rounded-control border"
      style={style}
    >
      <div className="bg-primary text-primary-foreground p-5">
        <p className="text-sm font-medium">You&apos;re invited</p>
        <p className="text-2xl font-bold [overflow-wrap:anywhere]">
          {values.title.trim() || "Your event title"}
        </p>
      </div>
      {flyerSrc ? (
        // A local preview or our own API: next/image can't optimize either.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={flyerSrc}
          alt="Event flyer"
          className="max-h-96 w-full object-contain"
        />
      ) : null}
      <div className="flex flex-col gap-3 p-5">
        <p className="flex items-start gap-2">
          <CalendarDays aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            {starts ?? "Date and time to be announced"}
            {ends ? <span className="block">until {ends}</span> : null}
          </span>
        </p>
        {values.location.trim() ? (
          <p className="flex items-start gap-2">
            <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span className="[overflow-wrap:anywhere]">
              {values.location.trim()}
            </span>
          </p>
        ) : null}
        {deadline || (Number.isInteger(guests) && guests >= 1) ? (
          <p className="flex items-start gap-2">
            <Users aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>
              {deadline ? `Please reply by ${deadline}. ` : ""}
              {Number.isInteger(guests) && guests >= 1
                ? `Up to ${guests} ${guests === 1 ? "person" : "people"} per reply.`
                : ""}
            </span>
          </p>
        ) : null}
        {htmlText(values.descriptionHtml) ? (
          <EventDescription html={values.descriptionHtml} />
        ) : null}

        <span className="bg-primary text-primary-foreground inline-flex min-h-11 items-center justify-center self-start rounded-control px-4 font-medium">
          RSVP
        </span>
      </div>
    </section>
  );
}

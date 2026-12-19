import { CalendarDays, Clock, MapPin, Users } from "lucide-react";
import { formatInZone } from "@/lib/zoned-time";
import { EventDescription } from "./event-description";

export interface EventSummaryData {
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  timeZone: string | null;
  location: string | null;
  rsvpDeadline: string | null;
  maxGuestsPerRsvp: number | null;
  descriptionHtml: string | null;
  flyerUrl: string | null;
}

/** The host's read-only view of an event: the facts, the flyer, the text. */
export function EventSummary({ event }: { event: EventSummaryData }) {
  const zone = event.timeZone;
  const at = (iso: string | null) =>
    iso && zone ? formatInZone(new Date(iso), zone) : null;
  const starts = at(event.startsAt);
  const ends = at(event.endsAt);
  const deadline = at(event.rsvpDeadline);

  return (
    <div className="flex flex-col gap-4">
      {event.flyerUrl ? (
        // Our own API, with a version in the address; next/image can't help.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={event.flyerUrl}
          alt="Event flyer"
          className="border-border max-h-96 w-full rounded-control border object-contain"
        />
      ) : null}
      <dl className="flex flex-col gap-3">
        <Fact icon={CalendarDays} label="When">
          {starts ?? "Not set yet"}
          {ends ? <span className="block">until {ends}</span> : null}
        </Fact>
        {event.location ? (
          <Fact icon={MapPin} label="Where">
            {event.location}
          </Fact>
        ) : null}
        {deadline ? (
          <Fact icon={Clock} label="Reply by">
            {deadline}
          </Fact>
        ) : null}
        {event.maxGuestsPerRsvp ? (
          <Fact icon={Users} label="Most people per reply">
            {event.maxGuestsPerRsvp}
          </Fact>
        ) : null}
      </dl>
      {event.descriptionHtml ? (
        <EventDescription html={event.descriptionHtml} />
      ) : null}
    </div>
  );
}

function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof CalendarDays;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <dt className="text-muted-foreground flex items-center gap-2 text-sm">
        <Icon aria-hidden className="size-5 shrink-0" />
        {label}
      </dt>
      <dd className="pl-7">{children}</dd>
    </div>
  );
}

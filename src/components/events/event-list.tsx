import { CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { formatInZone } from "@/lib/zoned-time";
import { StatusBadge, type EventStatusName } from "./status-badge";

export interface EventListItem {
  id: string;
  title: string;
  status: EventStatusName;
  startsAt: string | null;
  timeZone: string | null;
  location: string | null;
}

export const FILTERS = [
  { value: undefined, label: "All" },
  { value: "DRAFT", label: "Drafts" },
  { value: "PUBLISHED", label: "Published" },
  { value: "COMPLETED", label: "Over" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

export type EventFilter = (typeof FILTERS)[number]["value"];

/** When the event starts, in the zone the host chose, or a plain "not set". */
export function whenText(event: Pick<EventListItem, "startsAt" | "timeZone">) {
  if (!event.startsAt || !event.timeZone) return "No date yet";
  return formatInZone(new Date(event.startsAt), event.timeZone);
}

/**
 * The host's events, one link each, with a filter by status. The filter is
 * made of links (`?status=`), so it works without scripts, can be bookmarked,
 * and the current one is marked for screen readers with aria-current.
 */
export function EventList({
  events,
  filter,
  hrefFor = (value) => (value ? `/events?status=${value}` : "/events"),
}: {
  events: EventListItem[];
  filter: EventFilter;
  hrefFor?: (value: EventFilter) => string;
}) {
  return (
    <>
      <nav aria-label="Filter events by status" className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {FILTERS.map(({ value, label }) => {
            const current = value === filter;
            return (
              <li key={label}>
                <Link
                  href={hrefFor(value)}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border px-4 font-medium",
                    current
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border hover:bg-muted",
                  )}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {events.length === 0 ? (
        filter ? (
          <EmptyState
            icon={CalendarDays}
            title="Nothing here"
            description="None of your events match this filter."
            action={
              <Button asChild variant="outline">
                <Link href={hrefFor(undefined)}>Show all events</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="No events yet"
            description="Create your first event to start inviting people."
            action={
              <Button asChild>
                <Link href="/events/new">Create event</Link>
              </Button>
            }
          />
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map((event) => (
            <li
              key={event.id}
              className="border-border rounded-control border p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">
                  <Link
                    href={`/events/${event.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {event.title}
                  </Link>
                </h2>
                <StatusBadge status={event.status} />
              </div>
              <p className="text-muted-foreground mt-2 flex items-start gap-2">
                <CalendarDays aria-hidden className="mt-0.5 size-5 shrink-0" />
                <span>{whenText(event)}</span>
              </p>
              {event.location ? (
                <p className="text-muted-foreground mt-1 flex items-start gap-2">
                  <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
                  <span className="[overflow-wrap:anywhere]">
                    {event.location}
                  </span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

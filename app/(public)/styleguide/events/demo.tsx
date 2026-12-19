"use client";
import { useState } from "react";
import { EventActions } from "@/components/events/event-actions";
import {
  EventList,
  FILTERS,
  type EventListItem,
} from "@/components/events/event-list";
import { EventSummary } from "@/components/events/event-summary";
import {
  StatusBadge,
  type EventStatusName,
} from "@/components/events/status-badge";

const LIST: EventListItem[] = [
  {
    id: "e1",
    title: "Backyard party",
    status: "PUBLISHED",
    startsAt: "2030-06-01T23:00:00.000Z",
    timeZone: "America/Chicago",
    location: "12 Elm Street",
  },
  {
    id: "e2",
    title:
      "Supercalifragilisticexpialidocious-anniversary-celebration-with-an-extremely-long-unbroken-title",
    status: "DRAFT",
    startsAt: null,
    timeZone: null,
    location: null,
  },
  {
    id: "e3",
    title: "Reunion",
    status: "CANCELLED",
    startsAt: "2030-03-01T18:00:00.000Z",
    timeZone: "Europe/Paris",
    location: "Café de la Paix",
  },
  {
    id: "e4",
    title: "Last year's picnic",
    status: "COMPLETED",
    startsAt: "2029-07-04T16:00:00.000Z",
    timeZone: "America/New_York",
    location: null,
  },
];

export function EventsDemo({
  status,
  empty,
  filter,
}: {
  status: EventStatusName;
  empty: boolean;
  filter?: string;
}) {
  const [deleted, setDeleted] = useState(false);
  const current = FILTERS.find((f) => f.value === filter)?.value;
  return (
    <>
      <section aria-labelledby="list-title" className="mb-12">
        <h2 id="list-title" className="mb-4 text-2xl font-semibold">
          List
        </h2>
        <EventList
          events={empty || current ? [] : LIST}
          filter={current}
          hrefFor={(value) =>
            value ? `/styleguide/events?filter=${value}` : "/styleguide/events"
          }
        />
      </section>
      <section aria-labelledby="page-title">
        <h2
          id="page-title"
          className="mb-4 flex flex-wrap gap-3 text-2xl font-semibold"
        >
          Event page <StatusBadge status={status} />
        </h2>
        {deleted ? (
          <p role="status">Back to the list.</p>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <EventSummary
              event={{
                title: "Backyard party",
                startsAt: "2030-06-01T23:00:00.000Z",
                endsAt: "2030-06-02T02:00:00.000Z",
                timeZone: "America/Chicago",
                location: "12 Elm Street",
                rsvpDeadline: "2030-05-25T17:00:00.000Z",
                maxGuestsPerRsvp: 6,
                descriptionHtml:
                  "<p>Bring a <strong>dish</strong> to share.</p>",
                flyerUrl: null,
              }}
            />
            <aside aria-label="Actions">
              <EventActions
                id="e1"
                title="Backyard party"
                status={status}
                inviteUrl={
                  status === "PUBLISHED" || status === "CANCELLED"
                    ? "https://rsvp.example.test/i/Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MDEy"
                    : null
                }
                afterDelete={() => setDeleted(true)}
              />
            </aside>
          </div>
        )}
      </section>
    </>
  );
}

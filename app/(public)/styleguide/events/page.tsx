import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { EventStatusName } from "@/components/events/status-badge";
import { EventsDemo } from "./demo";

export const metadata: Metadata = {
  title: "Events screens",
  robots: { index: false },
};

const STATUSES = ["DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"] as const;

// The My events list and the event page's actions on their own, for
// developers and the browser tests, which have no database to sign in to.
// It exists only outside production. `?status=` picks the event's state and
// `?list=empty` shows the empty list.
export default function EventsDemoPage({
  searchParams,
}: PageProps<"/styleguide/events">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Events screens</h1>
      <Suspense>
        <Demo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Demo({
  searchParams,
}: Pick<PageProps<"/styleguide/events">, "searchParams">) {
  const { status, list, filter } = await searchParams;
  const picked = STATUSES.find((s) => s === status) ?? "PUBLISHED";
  return (
    <EventsDemo
      status={picked as EventStatusName}
      empty={list === "empty"}
      filter={typeof filter === "string" ? filter : undefined}
    />
  );
}

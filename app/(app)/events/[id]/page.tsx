import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EventActions } from "@/components/events/event-actions";
import { EventSummary } from "@/components/events/event-summary";
import { StatusBadge } from "@/components/events/status-badge";
import { SESSION_COOKIE, userForSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { loadEventFor, serializeEvent } from "@/server/events/service";
import { ApiError } from "@/server/http/errors";

export const metadata: Metadata = {
  title: "Event",
  robots: { index: false },
};

// The host's page for one event. Someone else's event, or one that doesn't
// exist, is the same 404 page.
export default async function EventPage({ params }: PageProps<"/events/[id]">) {
  const { id } = await params;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const now = new Date();
  const user = token ? await userForSession(db(), token, now) : null;
  if (!user) redirect("/login");

  let event;
  try {
    event = serializeEvent(await loadEventFor(user, id), now);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  return (
    <>
      <p className="mb-4">
        <Link href="/events" className="underline underline-offset-4">
          ← My events
        </Link>
      </p>
      <div className="mb-6 flex flex-wrap items-start gap-3">
        <h1 className="min-w-0 text-3xl font-bold [overflow-wrap:anywhere]">
          {event.title}
        </h1>
        <StatusBadge status={event.status} className="mt-2" />
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <EventSummary event={event} />
        <aside aria-label="Actions">
          <EventActions
            id={event.id}
            title={event.title}
            status={event.status}
            inviteUrl={event.inviteUrl}
          />
        </aside>
      </div>
    </>
  );
}

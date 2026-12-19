import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EventForm } from "@/components/events/event-form";
import { SESSION_COOKIE, userForSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { loadEventFor, serializeEvent } from "@/server/events/service";
import { ApiError } from "@/server/http/errors";
import { eventToFormValues } from "@/lib/event-form";

export const metadata: Metadata = {
  title: "Edit event",
  robots: { index: false },
};

// The layout already sends anonymous visitors to sign-in; this page needs the
// user itself to load the event. Someone else's event, or one that doesn't
// exist, is the same 404 page.
export default async function EditEventPage({
  params,
}: PageProps<"/events/[id]/edit">) {
  const { id } = await params;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? await userForSession(db(), token, new Date()) : null;
  if (!user) redirect("/login");

  let event;
  try {
    event = serializeEvent(await loadEventFor(user, id), new Date());
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  return (
    <>
      <p className="mb-4">
        <Link
          href={`/events/${event.id}`}
          className="underline underline-offset-4"
        >
          ← Back to the event
        </Link>
      </p>
      <h1 className="mb-6 text-3xl font-bold">Edit event</h1>
      <EventForm
        eventId={event.id}
        status={event.status}
        initial={eventToFormValues(event, "")}
        initialFlyerUrl={event.flyerUrl}
      />
    </>
  );
}

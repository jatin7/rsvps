import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EventList, FILTERS } from "@/components/events/event-list";
import { Button } from "@/components/ui/button";
import { SESSION_COOKIE, userForSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { listEventsFor, serializeEvent } from "@/server/events/service";

export const metadata: Metadata = {
  title: "My events",
  robots: { index: false },
};

// Only the signed-in user's own events, soonest first (ticket 20).
export default async function MyEventsPage({
  searchParams,
}: PageProps<"/events">) {
  const { status } = await searchParams;
  const filter = FILTERS.find((f) => f.value === status)?.value;

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const now = new Date();
  const user = token ? await userForSession(db(), token, now) : null;
  if (!user) redirect("/login");

  const rows = await listEventsFor(
    user,
    { status: filter, sort: "start", limit: 100, offset: 0 },
    now,
  );

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">My events</h1>
        <Button asChild>
          <Link href="/events/new">Create event</Link>
        </Button>
      </div>
      <EventList
        filter={filter}
        events={rows.map((row) => serializeEvent(row, now))}
      />
    </>
  );
}

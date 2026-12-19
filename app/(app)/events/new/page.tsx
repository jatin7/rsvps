import type { Metadata } from "next";
import { EventForm } from "@/components/events/event-form";

export const metadata: Metadata = {
  title: "New event",
  robots: { index: false },
};

export default function NewEventPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">New event</h1>
      <EventForm />
    </>
  );
}

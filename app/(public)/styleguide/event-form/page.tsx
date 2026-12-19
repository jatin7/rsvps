import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventFormDemo } from "./demo";

export const metadata: Metadata = {
  title: "Event form",
  robots: { index: false },
};

// The event form on its own, for developers and the browser tests, which
// have no database to sign in to. It exists only outside production.
export default function EventFormDemoPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Event form</h1>
      <EventFormDemo />
    </>
  );
}

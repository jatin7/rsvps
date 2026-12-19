"use client";
import { useState } from "react";
import { EventForm } from "@/components/events/event-form";

export function EventFormDemo() {
  const [created, setCreated] = useState<string>();
  return (
    <>
      <EventForm onCreated={setCreated} />
      {created ? <p role="status">Created event {created}.</p> : null}
    </>
  );
}

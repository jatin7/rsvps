import { describe, expect, it } from "vitest";
import {
  eventToFormValues,
  toCreatePayload,
  toUpdatePayload,
  validateEventForm,
  type EventFormValues,
} from "@/lib/event-form";

const empty: EventFormValues = {
  title: "",
  startsAt: "",
  endsAt: "",
  timeZone: "America/Chicago",
  location: "",
  rsvpDeadline: "",
  maxGuestsPerRsvp: "",
  themeColor: "",
};
const filled: EventFormValues = {
  ...empty,
  title: " Summer party ",
  startsAt: "2027-06-01T18:00",
  endsAt: "2027-06-01T22:00",
  rsvpDeadline: "2027-05-25T12:00",
  location: " 12 Elm Street ",
  maxGuestsPerRsvp: "6",
  themeColor: "#1A2B3C",
};

describe("validateEventForm", () => {
  it("a draft needs only a title", () => {
    expect(validateEventForm({ ...empty, title: "x" }, "draft").errors).toEqual(
      {},
    );
    expect(validateEventForm(empty, "draft").errors).toEqual({
      title: "Enter a title.",
    });
  });

  it("saving needs a start and a time zone too", () => {
    const { errors } = validateEventForm(
      { ...empty, title: "x", timeZone: "" },
      "save",
    );
    expect(errors).toEqual({
      timeZone: "Choose a time zone.",
      startsAt: "Enter when the event starts.",
    });
  });

  it("accepts a complete event and reads times in the chosen zone", () => {
    const { errors, parsed } = validateEventForm(filled, "save");
    expect(errors).toEqual({});
    expect(parsed.startsAt?.toISOString()).toBe("2027-06-01T23:00:00.000Z");
    expect(parsed.maxGuestsPerRsvp).toBe(6);
  });

  it("checks the order of the dates", () => {
    const { errors } = validateEventForm(
      {
        ...filled,
        endsAt: "2027-06-01T17:00",
        rsvpDeadline: "2027-06-02T09:00",
      },
      "draft",
    );
    expect(Object.keys(errors).sort()).toEqual(["endsAt", "rsvpDeadline"]);
  });

  it("checks each field", () => {
    const { errors } = validateEventForm(
      {
        ...filled,
        title: "x".repeat(201),
        location: "y".repeat(301),
        maxGuestsPerRsvp: "0",
        themeColor: "red",
        endsAt: "garbage",
      },
      "draft",
    );
    expect(Object.keys(errors).sort()).toEqual([
      "endsAt",
      "location",
      "maxGuestsPerRsvp",
      "themeColor",
      "title",
    ]);
    expect(
      validateEventForm({ ...filled, maxGuestsPerRsvp: "abc" }, "draft").errors
        .maxGuestsPerRsvp,
    ).toBe("Enter a number.");
    expect(
      validateEventForm({ ...filled, maxGuestsPerRsvp: "2.5" }, "draft").errors
        .maxGuestsPerRsvp,
    ).toBeTruthy();
  });

  it("asks for a zone when times are given without one", () => {
    const { errors } = validateEventForm({ ...filled, timeZone: "" }, "draft");
    expect(errors.timeZone).toBe("Choose a time zone.");
    expect(
      validateEventForm({ ...filled, timeZone: "Mars/Olympus" }, "draft").errors
        .timeZone,
    ).toBeTruthy();
  });
});

describe("payloads", () => {
  it("create sends only what is filled in", () => {
    const draft = validateEventForm({ ...empty, title: " x " }, "draft");
    expect(toCreatePayload({ ...empty, title: " x " }, draft.parsed)).toEqual({
      title: "x",
      timeZone: "America/Chicago",
    });
    const full = validateEventForm(filled, "save");
    expect(toCreatePayload(filled, full.parsed)).toEqual({
      title: "Summer party",
      startsAt: "2027-06-01T23:00:00.000Z",
      endsAt: "2027-06-02T03:00:00.000Z",
      rsvpDeadline: "2027-05-25T17:00:00.000Z",
      timeZone: "America/Chicago",
      location: "12 Elm Street",
      maxGuestsPerRsvp: 6,
      themeColor: "#1A2B3C",
    });
  });

  it("update clears emptied fields with null", () => {
    const { parsed } = validateEventForm({ ...empty, title: "x" }, "draft");
    expect(toUpdatePayload({ ...empty, title: "x" }, parsed)).toEqual({
      title: "x",
      startsAt: null,
      endsAt: null,
      rsvpDeadline: null,
      timeZone: "America/Chicago",
      location: null,
      maxGuestsPerRsvp: null,
      themeColor: null,
    });
  });

  it("an event loads back into the form in its own zone", () => {
    const values = eventToFormValues(
      {
        title: "Party",
        startsAt: "2027-06-01T23:00:00.000Z",
        endsAt: null,
        timeZone: "America/Chicago",
        location: null,
        rsvpDeadline: "2027-05-25T17:00:00.000Z",
        maxGuestsPerRsvp: 6,
        themeColor: "#1A2B3C",
      },
      "UTC",
    );
    expect(values).toMatchObject({
      startsAt: "2027-06-01T18:00",
      endsAt: "",
      rsvpDeadline: "2027-05-25T12:00",
      maxGuestsPerRsvp: "6",
    });
    expect(
      eventToFormValues(
        {
          ...values,
          startsAt: null,
          endsAt: null,
          timeZone: null,
          location: null,
          rsvpDeadline: null,
          maxGuestsPerRsvp: null,
          themeColor: null,
        },
        "Asia/Kolkata",
      ).timeZone,
    ).toBe("Asia/Kolkata");
  });
});

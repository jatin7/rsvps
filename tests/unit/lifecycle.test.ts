import { describe, expect, it } from "vitest";
import {
  acceptsResponses,
  allowsReminders,
  assertAcceptsResponses,
  effectiveStatus,
  eventEndsAt,
} from "@/server/events/lifecycle";
import {
  newInviteToken,
  publishProblems,
} from "@/server/events/lifecycle-service";

const at = (iso: string) => new Date(iso);
const event = (over: Partial<Parameters<typeof effectiveStatus>[0]> = {}) => ({
  status: "PUBLISHED" as const,
  startsAt: at("2030-06-01T18:00:00Z"),
  endsAt: null,
  ...over,
});

describe("effectiveStatus", () => {
  it("keeps a published event published until it ends", () => {
    expect(effectiveStatus(event(), at("2030-06-01T21:59:59Z"))).toBe(
      "PUBLISHED",
    );
  });
  it("without an end time, an event lasts four hours", () => {
    expect(eventEndsAt(event())).toEqual(at("2030-06-01T22:00:00Z"));
    expect(effectiveStatus(event(), at("2030-06-01T22:00:00Z"))).toBe(
      "COMPLETED",
    );
  });
  it("uses the end time when there is one", () => {
    const e = event({ endsAt: at("2030-06-01T19:00:00Z") });
    expect(effectiveStatus(e, at("2030-06-01T18:59:00Z"))).toBe("PUBLISHED");
    expect(effectiveStatus(e, at("2030-06-01T19:00:00Z"))).toBe("COMPLETED");
  });
  it("never turns a draft or a cancelled event into anything else", () => {
    const late = at("2040-01-01T00:00:00Z");
    expect(effectiveStatus(event({ status: "DRAFT" }), late)).toBe("DRAFT");
    expect(effectiveStatus(event({ status: "CANCELLED" }), late)).toBe(
      "CANCELLED",
    );
  });
  it("a published event with no start time never completes", () => {
    expect(
      effectiveStatus(event({ startsAt: null }), at("2040-01-01T00:00:00Z")),
    ).toBe("PUBLISHED");
  });
});

describe("what each state allows", () => {
  const now = at("2030-05-01T00:00:00Z");
  it("only a live, published event takes responses and sends reminders", () => {
    expect(acceptsResponses(event(), now)).toBe(true);
    expect(allowsReminders(event(), now)).toBe(true);
    for (const status of ["DRAFT", "CANCELLED", "COMPLETED"] as const) {
      expect(acceptsResponses(event({ status }), now)).toBe(false);
      expect(allowsReminders(event({ status }), now)).toBe(false);
    }
  });
  it("a finished event takes none", () => {
    const later = at("2030-06-02T00:00:00Z");
    expect(acceptsResponses(event(), later)).toBe(false);
    expect(allowsReminders(event(), later)).toBe(false);
  });
  it("refuses with a message that says why", () => {
    expect(() =>
      assertAcceptsResponses(event({ status: "CANCELLED" }), now),
    ).toThrow(/cancelled/);
    expect(() =>
      assertAcceptsResponses(event({ status: "DRAFT" }), now),
    ).toThrow(/isn't open/);
    expect(() =>
      assertAcceptsResponses(event(), at("2031-01-01T00:00:00Z")),
    ).toThrow(/is over/);
    expect(() => assertAcceptsResponses(event(), now)).not.toThrow();
  });
});

describe("publishProblems", () => {
  const now = at("2030-05-01T00:00:00Z");
  it("lists every missing field at once", () => {
    expect(
      Object.keys(
        publishProblems({ title: " ", startsAt: null, timeZone: null }, now),
      ),
    ).toEqual(["title", "startsAt", "timeZone"]);
  });
  it("refuses a start time in the past", () => {
    const p = publishProblems(
      { title: "x", startsAt: at("2030-04-30T00:00:00Z"), timeZone: "UTC" },
      now,
    );
    expect(p.startsAt?.[0]).toMatch(/in the past/);
  });
  it("accepts a complete event", () => {
    expect(
      publishProblems(
        { title: "x", startsAt: at("2030-06-01T00:00:00Z"), timeZone: "UTC" },
        now,
      ),
    ).toEqual({});
  });
});

describe("newInviteToken", () => {
  it("is 192 bits of URL-safe randomness, never repeated", () => {
    const tokens = Array.from({ length: 500 }, newInviteToken);
    expect(new Set(tokens).size).toBe(500);
    for (const t of tokens) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(Buffer.from(t, "base64url")).toHaveLength(24);
    }
  });
});

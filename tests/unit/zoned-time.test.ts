import { describe, expect, it } from "vitest";
import { contrastRatio, readableTextColor } from "@/lib/color";
import {
  formatInZone,
  instantToWallTime,
  wallTimeToInstant,
} from "@/lib/zoned-time";

describe("wallTimeToInstant", () => {
  it("reads the time in the event's zone, not the machine's", () => {
    expect(
      wallTimeToInstant("2027-06-01T18:00", "America/Chicago")?.toISOString(),
    ).toBe("2027-06-01T23:00:00.000Z");
    expect(
      wallTimeToInstant("2027-06-01T18:00", "Asia/Kolkata")?.toISOString(),
    ).toBe("2027-06-01T12:30:00.000Z");
    expect(wallTimeToInstant("2027-06-01T18:00", "UTC")?.toISOString()).toBe(
      "2027-06-01T18:00:00.000Z",
    );
  });

  it("follows daylight saving", () => {
    expect(
      wallTimeToInstant("2027-01-15T12:00", "America/Chicago")?.toISOString(),
    ).toBe("2027-01-15T18:00:00.000Z");
    // Autumn: 01:30 happens twice; either reading is a real instant.
    const fall = wallTimeToInstant("2027-11-07T01:30", "America/Chicago");
    expect(fall && instantToWallTime(fall, "America/Chicago")).toBe(
      "2027-11-07T01:30",
    );
    // Spring: 02:30 doesn't exist on 2027-03-14; it lands after the gap.
    const spring = wallTimeToInstant("2027-03-14T02:30", "America/Chicago");
    expect(spring?.toISOString()).toBe("2027-03-14T08:30:00.000Z");
  });

  it("rejects what isn't a date, an impossible date or an unknown zone", () => {
    for (const bad of [
      "",
      "tomorrow",
      "2027-06-01",
      "2027-02-30T10:00",
      "2027-13-01T10:00",
      "2027-06-01T25:00",
    ]) {
      expect(wallTimeToInstant(bad, "UTC"), bad).toBeNull();
    }
    expect(wallTimeToInstant("2027-06-01T18:00", "Mars/Olympus")).toBeNull();
  });
});

describe("instantToWallTime and formatInZone", () => {
  it("round-trips", () => {
    for (const zone of [
      "America/Chicago",
      "Asia/Kolkata",
      "Pacific/Auckland",
      "UTC",
    ]) {
      const wall = "2027-08-20T09:15";
      const instant = wallTimeToInstant(wall, zone)!;
      expect(instantToWallTime(instant, zone), zone).toBe(wall);
    }
  });

  it("always shows the zone label", () => {
    const text = formatInZone(
      new Date("2027-06-01T23:00:00Z"),
      "America/Chicago",
    );
    expect(text).toContain("6:00 PM");
    expect(text).toMatch(/CDT|GMT-5/);
  });
});

describe("readable colours", () => {
  it("picks white on dark and black on light", () => {
    expect(readableTextColor("#000080")).toBe("#ffffff");
    expect(readableTextColor("#FFEEAA")).toBe("#000000");
    expect(readableTextColor("#7a1f3d")).toBe("#ffffff");
  });
  it("always reaches at least 4.5:1 on mid tones, or gives the better of two", () => {
    for (const c of [
      "#808080",
      "#777777",
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#1A2b3C",
    ]) {
      const text = readableTextColor(c);
      expect(contrastRatio(c, text)!).toBeGreaterThanOrEqual(
        Math.max(contrastRatio(c, "#000000")!, contrastRatio(c, "#ffffff")!) -
          1e-9,
      );
    }
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("nope", "#fff")).toBeNull();
  });
});

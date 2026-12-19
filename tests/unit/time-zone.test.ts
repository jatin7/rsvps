import { describe, expect, it } from "vitest";
import { isValidTimeZone } from "@/lib/time-zone";

describe("isValidTimeZone", () => {
  it.each(["America/Chicago", "Europe/London", "Asia/Kolkata", "UTC"])(
    "accepts %s",
    (name) => expect(isValidTimeZone(name)).toBe(true),
  );
  it.each(["", " ", "Mars/Olympus", "CST6CDT6", "America/Chicago ", "chicago"])(
    "rejects %j",
    (name) => expect(isValidTimeZone(name)).toBe(false),
  );
});

import { describe, expect, it } from "vitest";
import { clearedSessionCookie, sessionCookie } from "@/server/auth/session";

const expires = new Date("2027-01-01T00:00:00Z");

describe("session cookie", () => {
  it("is HttpOnly and SameSite=Lax, and Secure over HTTPS", () => {
    const secure = sessionCookie("tok", expires, true);
    expect(secure).toContain("rsvp_session=tok");
    for (const attribute of ["HttpOnly", "SameSite=Lax", "Secure", "Path=/"]) {
      expect(secure).toContain(attribute);
    }
    expect(secure).toContain("Expires=Fri, 01 Jan 2027 00:00:00 GMT");
    expect(sessionCookie("tok", expires, false)).not.toContain("Secure");
  });

  it("is cleared with Max-Age=0 and the same protections", () => {
    const cleared = clearedSessionCookie(true);
    expect(cleared).toMatch(/^rsvp_session=;/);
    for (const attribute of [
      "Max-Age=0",
      "HttpOnly",
      "SameSite=Lax",
      "Secure",
    ]) {
      expect(cleared).toContain(attribute);
    }
  });
});

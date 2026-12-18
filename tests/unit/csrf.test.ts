import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/server/http/csrf";
import { ApiError } from "@/server/http/errors";

const APP = () => "https://rsvp.example.com";
const post = (headers: Record<string, string> = {}, method = "POST") =>
  new Request("https://rsvp.example.com/api/v1/things", { method, headers });

describe("assertSameOrigin", () => {
  it("allows a change that comes from this app", () => {
    expect(() =>
      assertSameOrigin(post({ origin: "https://rsvp.example.com" }), APP),
    ).not.toThrow();
  });

  it("refuses a change that comes from another site", () => {
    try {
      assertSameOrigin(post({ origin: "https://evil.example" }), APP);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(403);
    }
  });

  it("refuses a lookalike origin on another port or scheme", () => {
    for (const origin of [
      "http://rsvp.example.com",
      "https://rsvp.example.com:8443",
      "https://rsvp.example.com.evil.example",
      "null",
    ]) {
      expect(() => assertSameOrigin(post({ origin }), APP)).toThrow(ApiError);
    }
  });

  it("does not check reads", () => {
    expect(() =>
      assertSameOrigin(post({ origin: "https://evil.example" }, "GET"), APP),
    ).not.toThrow();
  });

  it("allows requests without an Origin header, and never reads the app URL for them", () => {
    const boom = () => {
      throw new Error("should not be read");
    };
    expect(() => assertSameOrigin(post(), boom)).not.toThrow();
  });

  it("checks every method that changes data", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(() =>
        assertSameOrigin(post({ origin: "https://evil.example" }, method), APP),
      ).toThrow(ApiError);
    }
  });
});

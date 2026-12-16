import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, notFound, withErrorHandling } from "@/server/http/errors";

afterEach(() => vi.restoreAllMocks());

const request = () => new Request("http://localhost/api/v1/events");

const run = (thrown: unknown) =>
  withErrorHandling(async () => {
    throw thrown;
  })(request(), undefined);

describe("withErrorHandling", () => {
  it("passes a successful response through", async () => {
    const response = await withErrorHandling(async () =>
      Response.json({ ok: true }),
    )(request(), undefined);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("answers an ApiError with its status and the standard envelope", async () => {
    const response = await run(notFound("No such event."));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: "No such event." },
    });
  });

  it("includes field messages when an ApiError has them", async () => {
    const response = await run(
      new ApiError(409, "conflict", "Already exists.", { email: ["Taken"] }),
    );
    expect(await response.json()).toEqual({
      error: {
        code: "conflict",
        message: "Already exists.",
        fields: { email: ["Taken"] },
      },
    });
  });

  it("answers a Zod validation error with 422 and per-field messages", async () => {
    const schema = z.object({
      name: z.string().min(1, "Enter a name"),
      size: z.number(),
    });
    const parsed = schema.safeParse({ name: "", size: "two" });
    const response = await run(parsed.error);
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.error.code).toBe("validation");
    expect(body.error.fields.name).toEqual(["Enter a name"]);
    expect(body.error.fields.size).toHaveLength(1);
  });

  it("hides unexpected errors: generic 500, no message, no stack trace", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await run(
      new Error("connect ECONNREFUSED 10.0.0.5:5432 user=rsvp_app"),
    );
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({
      error: {
        code: "internal_error",
        message: "Something went wrong. Please try again.",
      },
    });
    expect(text).not.toMatch(/ECONNREFUSED|rsvp_app|10\.0\.0\.5|at\s|stack/i);
    // Still logged on the server, with the route that failed.
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]![0]).toBe(
      "Unhandled error in GET /api/v1/events:",
    );
  });

  it("marks error responses as not cacheable", async () => {
    const response = await run(notFound());
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

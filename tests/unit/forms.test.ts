import { afterEach, describe, expect, it, vi } from "vitest";
import { applyServerErrors, sendJson, type ApiFailure } from "@/lib/forms";

afterEach(() => vi.unstubAllGlobals());

const failure = (over: Partial<ApiFailure>): ApiFailure => ({
  status: 422,
  code: "validation",
  message: "Some fields are invalid.",
  ...over,
});

describe("applyServerErrors", () => {
  it("puts each message on its field and shows no banner", () => {
    const setError = vi.fn();
    const banner = applyServerErrors(
      failure({
        fields: { email: ["Taken."], name: ["Too short.", "Add a surname."] },
      }),
      setError,
      ["name", "email"],
    );
    expect(setError).toHaveBeenCalledWith("email", {
      type: "server",
      message: "Taken.",
    });
    expect(setError).toHaveBeenCalledWith("name", {
      type: "server",
      message: "Too short. Add a surname.",
    });
    expect(banner).toBeUndefined();
  });

  it("shows messages for unknown or form-wide fields in the banner", () => {
    const setError = vi.fn();
    const banner = applyServerErrors(
      failure({
        fields: { _: ["Pick at least one date."], email: ["Taken."] },
      }),
      setError,
      ["email"],
    );
    expect(setError).toHaveBeenCalledTimes(1);
    expect(banner).toBe("Pick at least one date.");
  });

  it("shows the message of a non-validation error", () => {
    const banner = applyServerErrors(
      failure({ status: 429, code: "rate_limited", message: "Slow down." }),
      vi.fn(),
      [],
    );
    expect(banner).toBe("Slow down.");
  });
});

describe("sendJson", () => {
  it("sends JSON with same-origin credentials and returns the data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "1" }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendJson("/api/v1/x", { a: 1 });
    expect(result).toEqual({ ok: true, data: { id: "1" } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/x");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe('{"a":1}');
  });

  it("reads the standard error envelope", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: {
              code: "validation",
              message: "Bad.",
              fields: { email: ["Taken."] },
            },
          },
          { status: 422 },
        ),
      ),
    );
    const result = await sendJson("/api/v1/x", {});
    expect(result).toEqual({
      ok: false,
      error: {
        status: 422,
        code: "validation",
        message: "Bad.",
        fields: { email: ["Taken."] },
      },
    });
  });

  it("turns a network failure or a non-JSON error into a friendly message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const offline = await sendJson("/api/v1/x", {});
    expect(offline.ok).toBe(false);
    if (!offline.ok) expect(offline.error.message).toMatch(/connection/);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })),
    );
    const bad = await sendJson("/api/v1/x", {});
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.status).toBe(502);
      expect(bad.error.message).toMatch(/Something went wrong/);
    }
  });
});

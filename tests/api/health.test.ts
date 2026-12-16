import { describe, expect, it } from "vitest";
import { createApiClient } from "../support";

const api = createApiClient();

describe("GET /api/health", () => {
  it("reports the app and a working database", async () => {
    const response = await api.get("/api/health");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual({
      status: "ok",
      app: { version: "dev", uptimeSeconds: expect.any(Number) },
      db: { status: "ok", latencyMs: expect.any(Number) },
    });
  });
});

describe("unknown API paths", () => {
  it.each(["GET", "POST", "DELETE"])(
    "answer %s with a JSON 404 in the standard envelope",
    async (method) => {
      const response = await api.request(method, "/api/v1/no/such/endpoint");

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: {
          code: "not_found",
          message: "No API endpoint matches this path.",
        },
      });
    },
  );
});

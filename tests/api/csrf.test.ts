import { describe, expect, it } from "vitest";
import { createApiClient } from "../support";

const api = createApiClient();

// APP_URL in the test environment decides which Origin counts as "this app".
const appOrigin = () => new URL(process.env.APP_URL!).origin;

describe("cross-site request protection", () => {
  it("refuses a POST whose Origin is another site, before the handler runs", async () => {
    const response = await api.post("/api/v1/no/such/endpoint", {
      json: {},
      headers: { origin: "https://evil.example" },
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: {
        code: "forbidden",
        message: "This request came from another site and was refused.",
      },
    });
  });

  it("lets a POST from this app through to the handler", async () => {
    const response = await api.post("/api/v1/no/such/endpoint", {
      json: {},
      headers: { origin: appOrigin() },
    });

    expect(response.status).toBe(404);
  });

  it("does not check reads", async () => {
    const response = await api.get("/api/v1/no/such/endpoint", {
      headers: { origin: "https://evil.example" },
    });

    expect(response.status).toBe(404);
  });
});

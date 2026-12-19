import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { createApiClient, outbox } from "../support";

// Settings are read once per process: set the mode before the first request.
process.env.SIGNUP_MODE = "invite_only";

const api = createApiClient();

describe("signup when SIGNUP_MODE is invite_only (ADR-002)", () => {
  it("is closed: no account, no email", async () => {
    const response = await api.post("/api/v1/auth/signup", {
      json: {
        name: "Ana Lima",
        email: "ana@example.test",
        password: "correct horse battery",
      },
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: "forbidden", message: "Sign-up is by invitation only." },
    });
    expect(await db().select().from(users)).toEqual([]);
    expect(outbox.sent).toEqual([]);
  });
});

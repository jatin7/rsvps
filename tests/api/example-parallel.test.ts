// Example: test files run in parallel, each on its own database. This file
// registers the same email as example-users.test.ts at the same time
// without a conflict, because the two files never share data.
import { describe, expect, it } from "vitest";
import { createApiClient } from "../support";

const api = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });

describe("example: parallel test files", () => {
  it("has its own database, untouched by other files", async () => {
    const before = await api.get<{ users: unknown[] }>("/api/test/users");
    expect(before.body.users).toEqual([]);

    const created = await api.post("/api/test/users", {
      json: { name: "Ana Elsewhere", email: "ana@example.test" },
    });
    expect(created.status).toBe(201);
  });
});

// Example API tests for the harness, against the test-only route in
// tests/fixtures/app/api/test/users. They show the pattern every feature's
// tests follow: act through HTTP, assert on status codes, response bodies,
// what a later request returns, and what was handed to the email port.
import { describe, expect, it } from "vitest";
import {
  createAdmin,
  createApiClient,
  createVerifiedUser,
  outbox,
} from "../support";

const api = createApiClient({ appDirs: ["app", "tests/fixtures/app"] });

type UserList = {
  users: { email: string; name: string; verified: boolean; roles: string[] }[];
};

describe("example: a database-backed route", () => {
  it("creates a user that a later request returns, and sends a welcome email", async () => {
    const created = await api.post("/api/test/users", {
      json: { name: "Ana Lima", email: "ana@example.test" },
    });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      user: {
        id: expect.any(String),
        name: "Ana Lima",
        email: "ana@example.test",
      },
    });

    const listed = await api.get<UserList>("/api/test/users");
    expect(listed.body.users).toEqual([
      {
        email: "ana@example.test",
        name: "Ana Lima",
        verified: false,
        roles: [],
      },
    ]);

    expect(outbox.to("ana@example.test")).toEqual([
      {
        to: "ana@example.test",
        template: "welcome",
        data: { name: "Ana Lima" },
        idempotencyKey: expect.stringMatching(/^welcome:/),
      },
    ]);
  });

  it("starts every test with empty tables and an empty outbox", async () => {
    // The user and email from the previous test are gone.
    const listed = await api.get<UserList>("/api/test/users");
    expect(listed.body.users).toEqual([]);
    expect(outbox.sent).toEqual([]);
  });

  it("rejects invalid input with 422 and a message per field", async () => {
    const response = await api.post("/api/test/users", {
      json: { name: "  ", email: "not-an-email" },
    });
    expect(response.status).toBe(422);
    expect(response.body).toEqual({
      error: {
        code: "validation",
        message: "Some fields are invalid.",
        fields: {
          name: ["Enter a name"],
          email: ["Enter a valid email address"],
        },
      },
    });
    expect(outbox.sent).toEqual([]);
  });

  it("lets the database enforce unique emails, regardless of case", async () => {
    await createVerifiedUser({ email: "bo@example.test" });

    const response = await api.post("/api/test/users", {
      json: { name: "Bo Again", email: "BO@example.test" },
    });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "conflict", message: "That email is already registered." },
    });
  });

  it("keeps exactly one row when two identical requests arrive at once", async () => {
    const attempt = () =>
      api.post("/api/test/users", {
        json: { name: "Cy Twice", email: "cy@example.test" },
      });

    const statuses = (await Promise.all([attempt(), attempt()]))
      .map((response) => response.status)
      .sort();

    expect(statuses).toEqual([201, 409]);
    const listed = await api.get<UserList>("/api/test/users");
    expect(listed.body.users.map((user) => user.email)).toEqual([
      "cy@example.test",
    ]);
    expect(outbox.to("cy@example.test")).toHaveLength(1);
  });

  it("builds data with factories", async () => {
    await createAdmin({ email: "admin@example.test", name: "Ada Admin" });
    await createVerifiedUser({ email: "vera@example.test", name: "Vera" });

    const listed = await api.get<UserList>("/api/test/users");
    expect(listed.body.users).toEqual([
      {
        email: "admin@example.test",
        name: "Ada Admin",
        verified: true,
        roles: ["ADMIN", "USER"],
      },
      {
        email: "vera@example.test",
        name: "Vera",
        verified: true,
        roles: ["USER"],
      },
    ]);
  });
});

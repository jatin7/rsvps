import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { rateLimitEvents } from "@/server/db/schema";
import { RULES } from "@/server/rate-limit/rules";
import {
  createApiClient,
  createUser,
  createVerifiedUser,
  outbox,
} from "../support";

const api = createApiClient();
const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery";

let nextIp = 10;
/** A fresh client address per test, so tests never share an IP counter. */
const freshIp = () => `198.51.100.${nextIp++}`;

const post = (path: string, json: unknown, ip?: string) =>
  api.post(path, {
    json,
    headers: { origin: ORIGIN, ...(ip ? { "x-forwarded-for": ip } : {}) },
  });
const login = (email: string, password: string, ip?: string) =>
  post("/api/v1/auth/login", { email, password }, ip);

afterEach(() => vi.restoreAllMocks());

function expectThrottled(response: Awaited<ReturnType<typeof post>>) {
  expect(response.status).toBe(429);
  expect(response.body).toMatchObject({
    error: {
      code: "rate_limited",
      message: expect.stringMatching(/^Too many attempts\. Try again in /),
    },
  });
  const retryAfter = Number(response.headers.get("retry-after"));
  expect(Number.isInteger(retryAfter)).toBe(true);
  expect(retryAfter).toBeGreaterThan(0);
  return retryAfter;
}

describe("login throttling per address", () => {
  it("answers 429 with Retry-After after 20 attempts from one address", async () => {
    const ip = freshIp();
    for (let i = 0; i < RULES.login.limit; i++) {
      // A different email each time, so the per-account lockout stays out of it.
      expect(
        (await login(`u${i}@example.test`, "wrong password!!", ip)).status,
      ).toBe(401);
    }
    const retryAfter = expectThrottled(
      await login("u99@example.test", "wrong password!!", ip),
    );
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
    expect(retryAfter).toBeGreaterThan(14 * 60);
  });

  it("throttles correct passwords too, and leaves other addresses alone", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const ip = freshIp();
    for (let i = 0; i < RULES.login.limit; i++)
      await login(`u${i}@example.test`, "wrong password!!", ip);

    expect((await login("ana@example.test", PASSWORD, ip)).status).toBe(429);
    expect((await login("ana@example.test", PASSWORD, freshIp())).status).toBe(
      200,
    );
  });

  it("can't be dodged by typing extra addresses in x-forwarded-for", async () => {
    const real = freshIp();
    for (let i = 0; i < RULES.login.limit; i++) {
      // The proxy's own entry is last; the caller can only add in front of it.
      await login(
        `u${i}@example.test`,
        "wrong password!!",
        `203.0.113.${i}, ${real}`,
      );
    }
    expect(
      (
        await login(
          "x@example.test",
          "wrong password!!",
          `203.0.113.200, ${real}`,
        )
      ).status,
    ).toBe(429);
  });

  it("applies no address limit when there is no proxy header", async () => {
    for (let i = 0; i < RULES.login.limit + 3; i++) {
      expect(
        (await login(`u${i}@example.test`, "wrong password!!")).status,
      ).toBe(401);
    }
  });
});

describe("login lockout per account", () => {
  it("locks an account after five failures, even against the right password", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    for (let i = 0; i < 5; i++) {
      expect(
        (await login("ana@example.test", "wrong password!!", freshIp())).status,
      ).toBe(401);
    }
    // From a different address: the lock is on the account.
    const locked = await login("ana@example.test", PASSWORD, freshIp());
    const retryAfter = expectThrottled(locked);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(retryAfter).toBeGreaterThan(55);
  });

  it("treats an unknown email exactly the same, so it reveals nothing", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    const run = async (email: string) => {
      const out: Array<[number, string | null]> = [];
      for (let i = 0; i < 8; i++) {
        const r = await login(email, "wrong password!!", freshIp());
        out.push([r.status, r.status === 429 ? "429" : null]);
      }
      return out;
    };
    const known = await run("ana@example.test");
    const unknown = await run("nobody@example.test");
    expect(unknown).toEqual(known);
    expect(known.map((x) => x[0])).toEqual([
      401, 401, 401, 401, 401, 429, 429, 429,
    ]);
  });

  it("doesn't count attempts made while locked, so the wait can't be extended", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    for (let i = 0; i < 5; i++)
      await login("ana@example.test", "wrong password!!", freshIp());
    const first = expectThrottled(
      await login("ana@example.test", "wrong password!!", freshIp()),
    );
    for (let i = 0; i < 10; i++)
      await login("ana@example.test", "wrong password!!", freshIp());
    const later = expectThrottled(
      await login("ana@example.test", "wrong password!!", freshIp()),
    );
    expect(later).toBeLessThanOrEqual(first);
  });

  it("forgets earlier failures after a successful sign-in", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    for (let i = 0; i < 4; i++)
      await login("ana@example.test", "wrong password!!", freshIp());
    expect((await login("ana@example.test", PASSWORD, freshIp())).status).toBe(
      200,
    );
    for (let i = 0; i < 4; i++) {
      expect(
        (await login("ana@example.test", "wrong password!!", freshIp())).status,
      ).toBe(401);
    }
    expect((await login("ana@example.test", PASSWORD, freshIp())).status).toBe(
      200,
    );
  });

  it("is case-insensitive about the address", async () => {
    await createVerifiedUser({ email: "ana@example.test", password: PASSWORD });
    for (let i = 0; i < 5; i++)
      await login(
        i % 2 ? "ANA@example.test" : "ana@example.test",
        "wrong password!!",
        freshIp(),
      );
    expectThrottled(await login("Ana@Example.test", PASSWORD, freshIp()));
  });
});

describe("limits on endpoints that send email", () => {
  const cases = [
    {
      name: "signup",
      path: "/api/v1/auth/signup",
      ipRule: RULES.signupIp,
      emailRule: RULES.signupEmail,
      body: (email: string) => ({ name: "Ana", email, password: PASSWORD }),
    },
    {
      name: "resend-verification",
      path: "/api/v1/auth/resend-verification",
      ipRule: RULES.resendIp,
      emailRule: RULES.resendEmail,
      body: (email: string) => ({ email }),
    },
    {
      name: "password-reset request",
      path: "/api/v1/auth/password-reset/request",
      ipRule: RULES.resetIp,
      emailRule: RULES.resetEmail,
      body: (email: string) => ({ email }),
    },
  ];

  for (const c of cases) {
    it(`${c.name}: limited per email, whoever asks`, async () => {
      for (let i = 0; i < c.emailRule.limit; i++) {
        expect(
          (await post(c.path, c.body("ana@example.test"), freshIp())).status,
        ).toBe(202);
      }
      const throttled = await post(
        c.path,
        c.body("ana@example.test"),
        freshIp(),
      );
      const retryAfter = expectThrottled(throttled);
      expect(retryAfter).toBeLessThanOrEqual(60 * 60);
      // Another address isn't affected.
      expect(
        (await post(c.path, c.body("bo@example.test"), freshIp())).status,
      ).toBe(202);
    });

    it(`${c.name}: limited per address across different emails`, async () => {
      const ip = freshIp();
      for (let i = 0; i < c.ipRule.limit; i++) {
        expect(
          (await post(c.path, c.body(`u${i}@example.test`), ip)).status,
        ).toBe(202);
      }
      expectThrottled(await post(c.path, c.body("extra@example.test"), ip));
      expect(
        (await post(c.path, c.body("extra@example.test"), freshIp())).status,
      ).toBe(202);
    });

    it(`${c.name}: the same sequence of answers for a registered and an unregistered email`, async () => {
      await createUser({ email: "known@example.test" });
      const run = async (email: string) => {
        const out: Array<{ status: number; body: unknown; retry: boolean }> =
          [];
        for (let i = 0; i < c.emailRule.limit + 2; i++) {
          const r = await post(c.path, c.body(email), freshIp());
          out.push({
            status: r.status,
            // The wait differs by milliseconds between runs; its presence must not.
            body: r.status === 429 ? "throttled" : r.body,
            retry: r.headers.has("retry-after"),
          });
        }
        return out;
      };
      const known = await run("known@example.test");
      const unknown = await run("unknown@example.test");
      expect(unknown).toEqual(known);
    });
  }

  it("a throttled request sends no email", async () => {
    await createVerifiedUser({ email: "ana@example.test" });
    for (let i = 0; i < RULES.resetEmail.limit + 3; i++) {
      await post(
        "/api/v1/auth/password-reset/request",
        { email: "ana@example.test" },
        freshIp(),
      );
    }
    await vi.waitFor(() =>
      expect(outbox.to("ana@example.test")).toHaveLength(
        RULES.resetEmail.limit,
      ),
    );
  });
});

describe("token endpoints", () => {
  it("limits verify-email and password-reset confirm per address", async () => {
    const ip = freshIp();
    for (let i = 0; i < RULES.tokenConfirm.limit; i++) {
      expect(
        (await post("/api/v1/auth/verify-email", { token: `bad-${i}` }, ip))
          .status,
      ).toBe(400);
    }
    expectThrottled(
      await post("/api/v1/auth/verify-email", { token: "bad" }, ip),
    );
    // The counter is shared by both endpoints.
    expectThrottled(
      await post(
        "/api/v1/auth/password-reset/confirm",
        { token: "bad", newPassword: "a brand new passphrase" },
        ip,
      ),
    );
  });
});

describe("what is logged and stored", () => {
  it("logs throttling with the rule name only: no email, address or password", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ip = "198.51.100.200";
    for (let i = 0; i < RULES.login.limit + 1; i++) {
      await login("secret.person@example.test", "my-secret-password-1", ip);
    }
    for (let i = 0; i < 5; i++)
      await login(
        "secret.person@example.test",
        "my-secret-password-1",
        freshIp(),
      );

    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.length).toBeGreaterThan(0);
    const events = lines.map((l) => JSON.parse(l));
    expect(
      events.every(
        (e) => e.event === "rate_limited" && typeof e.rule === "string",
      ),
    ).toBe(true);
    const all = lines.join("\n");
    for (const secret of [
      "secret.person",
      "example.test",
      "my-secret-password-1",
      ip,
    ]) {
      expect(all).not.toContain(secret);
    }
    const stored = JSON.stringify(await db().select().from(rateLimitEvents));
    for (const secret of ["secret.person", "example.test", ip]) {
      expect(stored).not.toContain(secret);
    }
  });
});

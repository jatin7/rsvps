import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { rateLimitEvents } from "@/server/db/schema";
import {
  clear,
  consume,
  limitKey,
  recentAttempts,
  record,
  type RateLimitRule,
} from "@/server/rate-limit/limiter";
import {
  clearLoginFailures,
  lockoutSecondsLeft,
  recordLoginFailure,
} from "@/server/rate-limit/login-lockout";

const MINUTE = 60_000;
const rule: RateLimitRule = {
  name: "test.rule",
  limit: 3,
  windowMs: 10 * MINUTE,
};
const at = (minutes: number) =>
  new Date(Date.UTC(2027, 0, 1, 12, 0, 0) + minutes * MINUTE);

describe("the sliding-window limiter", () => {
  it("allows up to the limit, then refuses with the time until a slot frees", async () => {
    const results = [];
    for (const minute of [0, 1, 2, 3]) {
      results.push(await consume(rule, "someone", at(minute)));
    }
    expect(results.slice(0, 3)).toEqual([
      { allowed: true, remaining: 2 },
      { allowed: true, remaining: 1 },
      { allowed: true, remaining: 0 },
    ]);
    // The oldest attempt (minute 0) leaves the window at minute 10.
    expect(results[3]).toEqual({ allowed: false, retryAfterSeconds: 7 * 60 });
  });

  it("slides: a slot frees as the oldest attempt ages out, one at a time", async () => {
    for (const minute of [0, 4, 8]) await consume(rule, "k", at(minute));

    expect((await consume(rule, "k", at(9))).allowed).toBe(false);
    expect((await consume(rule, "k", at(10.5))).allowed).toBe(true); // minute 0 gone
    expect((await consume(rule, "k", at(10.6))).allowed).toBe(false); // 4 and 8 remain
    expect((await consume(rule, "k", at(14.5))).allowed).toBe(true); // minute 4 gone
  });

  it("does not count refused attempts, so hammering doesn't extend the wait", async () => {
    for (const minute of [0, 1, 2]) await consume(rule, "k", at(minute));
    for (let i = 0; i < 20; i++) await consume(rule, "k", at(3 + i * 0.1));
    expect(await db().select().from(rateLimitEvents)).toHaveLength(3);
    const result = await consume(rule, "k", at(9.9));
    expect(result).toEqual({ allowed: false, retryAfterSeconds: 6 });
  });

  it("keeps keys and rules apart", async () => {
    for (let i = 0; i < 3; i++) await consume(rule, "a", at(0));
    expect((await consume(rule, "a", at(0))).allowed).toBe(false);
    expect((await consume(rule, "b", at(0))).allowed).toBe(true);
    expect(
      (await consume({ ...rule, name: "other.rule" }, "a", at(0))).allowed,
    ).toBe(true);
  });

  it("lets exactly `limit` of many simultaneous requests through", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, () => consume(rule, "burst", at(0))),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    expect(await db().select().from(rateLimitEvents)).toHaveLength(3);
  });

  it("stores no personal data: only a keyed hash", async () => {
    await consume(rule, "ana@example.test", at(0));
    await consume(rule, "203.0.113.9", at(0));
    const rows = await db().select().from(rateLimitEvents);
    const text = JSON.stringify(rows);
    expect(text).not.toContain("ana@example.test");
    expect(text).not.toContain("203.0.113.9");
    for (const row of rows) expect(row.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(limitKey("a", "x")).not.toBe(limitKey("b", "x"));
    expect(limitKey("a", "x")).toBe(limitKey("a", "x"));
  });

  it("deletes events older than a day whenever it runs", async () => {
    await consume(rule, "old", at(0));
    expect(await db().select().from(rateLimitEvents)).toHaveLength(1);
    await consume(rule, "new", at(25 * 60));
    const rows = await db().select().from(rateLimitEvents);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.keyHash).toBe(limitKey(rule.name, "new"));
  });

  it("record, recentAttempts and clear work on a bucket", async () => {
    await record("b", "k", at(0));
    await record("b", "k", at(5));
    await record("b", "other", at(5));
    expect(await recentAttempts("b", "k", 10 * MINUTE, at(6))).toEqual([
      at(5),
      at(0),
    ]);
    expect(await recentAttempts("b", "k", 3 * MINUTE, at(6))).toEqual([at(5)]);
    await clear("b", "k");
    expect(await recentAttempts("b", "k", 10 * MINUTE, at(6))).toEqual([]);
    expect(await recentAttempts("b", "other", 10 * MINUTE, at(6))).toHaveLength(
      1,
    );
  });
});

describe("login lockout", () => {
  const fail = (n: number, start = 0) =>
    Promise.all(
      Array.from({ length: n }, (_, i) =>
        recordLoginFailure("ana@example.test", at(start + i * 0.01)),
      ),
    );

  it("is free for the first four failures", async () => {
    await fail(4);
    expect(await lockoutSecondsLeft("ana@example.test", at(0.1))).toBe(0);
  });

  it("waits a minute after the fifth failure, then doubles up to 15 minutes", async () => {
    const expected = [
      [5, 60],
      [6, 120],
      [7, 240],
      [8, 480],
      [9, 900],
      [12, 900],
    ] as const;
    for (const [failures, seconds] of expected) {
      await clearLoginFailures("ana@example.test");
      // All failures at the same instant, checked at that instant.
      await Promise.all(
        Array.from({ length: failures }, () =>
          recordLoginFailure("ana@example.test", at(0)),
        ),
      );
      expect(await lockoutSecondsLeft("ana@example.test", at(0))).toBe(seconds);
    }
  });

  it("ends when the delay has passed, and forgets old failures", async () => {
    await fail(5);
    expect(
      await lockoutSecondsLeft("ana@example.test", at(0.5)),
    ).toBeGreaterThan(0);
    expect(await lockoutSecondsLeft("ana@example.test", at(1.1))).toBe(0);
    expect(await lockoutSecondsLeft("ana@example.test", at(20))).toBe(0);
  });

  it("is per email, and clearing forgets the failures", async () => {
    await fail(5);
    expect(await lockoutSecondsLeft("bo@example.test", at(0.1))).toBe(0);
    await clearLoginFailures("ana@example.test");
    expect(await lockoutSecondsLeft("ana@example.test", at(0.1))).toBe(0);
  });
});

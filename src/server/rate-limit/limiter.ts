// A sliding-window rate limiter on PostgreSQL (ticket 12), shared by every
// route that needs one (auth now, public RSVP endpoints in ticket 31).
//
// Each allowed attempt is a row; a key may make `limit` attempts in any
// `windowMs` span. Attempts over the limit are refused and not recorded, so
// hammering a limit doesn't extend it. A per-key advisory lock makes the
// count-then-insert step atomic, so simultaneous requests can't all squeeze
// through. Keys are HMACs: neither addresses nor emails are stored.
import { createHmac } from "node:crypto";
import { and, count, eq, gt, lte, min, sql } from "drizzle-orm";
import { db, type Database } from "@/server/db/client";
import { rateLimitEvents } from "@/server/db/schema";
import { env } from "@/server/env";

export interface RateLimitRule {
  /** Names the counter, e.g. "signup.ip". Also what a throttle log line shows. */
  name: string;
  /** Attempts allowed in the window. */
  limit: number;
  windowMs: number;
}

export type LimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

/** Events older than this are deleted whenever any limiter runs. */
const KEEP_MS = 24 * 60 * 60 * 1000;

/** A stable, non-reversible key for an address, email or other identifier. */
export function limitKey(rule: string, value: string): string {
  return createHmac("sha256", env().BETTER_AUTH_SECRET)
    .update(`rate-limit:${rule}:${value}`)
    .digest("hex");
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function lock(tx: Tx, bucket: string, keyHash: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${bucket + ":" + keyHash}, 0))`,
  );
}

async function purge(tx: Tx, now: Date) {
  await tx
    .delete(rateLimitEvents)
    .where(lte(rateLimitEvents.createdAt, new Date(now.getTime() - KEEP_MS)));
}

/** Counts one attempt for `value` under `rule`, or refuses it. */
export async function consume(
  rule: RateLimitRule,
  value: string,
  now: Date,
  database: Database = db(),
): Promise<LimitResult> {
  const keyHash = limitKey(rule.name, value);
  const since = new Date(now.getTime() - rule.windowMs);
  return database.transaction(async (tx) => {
    await lock(tx, rule.name, keyHash);
    await purge(tx, now);
    const [row] = await tx
      .select({ used: count(), oldest: min(rateLimitEvents.createdAt) })
      .from(rateLimitEvents)
      .where(
        and(
          eq(rateLimitEvents.bucket, rule.name),
          eq(rateLimitEvents.keyHash, keyHash),
          gt(rateLimitEvents.createdAt, since),
        ),
      );
    const used = row?.used ?? 0;
    if (used >= rule.limit) {
      // Room appears when the oldest attempt in the window slides out.
      const freeAt = (row!.oldest as Date).getTime() + rule.windowMs;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((freeAt - now.getTime()) / 1000),
        ),
      };
    }
    await tx
      .insert(rateLimitEvents)
      .values({ bucket: rule.name, keyHash, createdAt: now });
    return { allowed: true, remaining: rule.limit - used - 1 };
  });
}

/** Attempts recorded for `value` in the last `windowMs`, newest first. */
export async function recentAttempts(
  bucket: string,
  value: string,
  windowMs: number,
  now: Date,
  database: Pick<Database, "select"> = db(),
): Promise<Date[]> {
  const rows = await database
    .select({ at: rateLimitEvents.createdAt })
    .from(rateLimitEvents)
    .where(
      and(
        eq(rateLimitEvents.bucket, bucket),
        eq(rateLimitEvents.keyHash, limitKey(bucket, value)),
        gt(rateLimitEvents.createdAt, new Date(now.getTime() - windowMs)),
      ),
    )
    .orderBy(sql`${rateLimitEvents.createdAt} desc`);
  return rows.map((r) => r.at);
}

/** Records an attempt without checking a limit. */
export async function record(
  bucket: string,
  value: string,
  now: Date,
  database: Pick<Database, "insert"> = db(),
): Promise<void> {
  await database
    .insert(rateLimitEvents)
    .values({ bucket, keyHash: limitKey(bucket, value), createdAt: now });
}

/** Forgets every attempt of `value` under `bucket`. */
export async function clear(
  bucket: string,
  value: string,
  database: Pick<Database, "delete"> = db(),
): Promise<void> {
  await database
    .delete(rateLimitEvents)
    .where(
      and(
        eq(rateLimitEvents.bucket, bucket),
        eq(rateLimitEvents.keyHash, limitKey(bucket, value)),
      ),
    );
}

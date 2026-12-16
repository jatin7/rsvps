import { sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";

/**
 * Drops every table, type and migration record. Run migrations afterwards.
 * Check resetRefusal() first.
 */
export async function resetDatabase(database: Database): Promise<void> {
  await database.execute(sql`drop schema if exists drizzle cascade`);
  await database.execute(sql`drop schema if exists public cascade`);
  await database.execute(sql`create schema public`);
}

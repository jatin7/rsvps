import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { pool } from "@/server/db/pool";
import * as schema from "@/server/db/schema";

export type Database = NodePgDatabase<typeof schema>;

/** Drizzle on the given pool. Every query it builds is parameterized. */
export function createDatabase(onPool: Pool): Database {
  return drizzle(onPool, { schema, casing: "snake_case" });
}

let cached: Database | undefined;

/** The app's database, on the shared pool. */
export function db(): Database {
  cached ??= createDatabase(pool());
  return cached;
}

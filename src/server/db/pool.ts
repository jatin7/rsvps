import { Pool } from "pg";
import { env } from "@/server/env";

/** A PostgreSQL pool with the project's connection settings. */
export function createPool(connectionString: string, max = 10): Pool {
  const created = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    application_name: "rsvps",
    // Sessions work in UTC, so dates computed in SQL never depend on the
    // server's time zone.
    options: "-c TimeZone=UTC",
  });
  // An idle client losing its connection must not crash the process.
  created.on("error", (error) => {
    console.error("PostgreSQL pool error:", error.message);
  });
  return created;
}

// Kept on globalThis so hot reloads in development reuse one pool.
const globalForDb = globalThis as typeof globalThis & { rsvpsPool?: Pool };

/** The app's shared pool, created on first use. */
export function pool(): Pool {
  globalForDb.rsvpsPool ??= createPool(env().DATABASE_URL);
  return globalForDb.rsvpsPool;
}

/** Closes the app's shared pool. For the test harness and scripts. */
export async function closePool(): Promise<void> {
  const current = globalForDb.rsvpsPool;
  globalForDb.rsvpsPool = undefined;
  await current?.end();
}

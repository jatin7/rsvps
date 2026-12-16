import { Pool } from "pg";
import { env } from "@/server/env";

// Kept on globalThis so hot reloads in development reuse one pool.
const globalForDb = globalThis as typeof globalThis & { rsvpsPool?: Pool };

/** The shared PostgreSQL connection pool, created on first use. */
export function pool(): Pool {
  if (!globalForDb.rsvpsPool) {
    const created = new Pool({
      connectionString: env().DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
    // An idle client losing its connection must not crash the process.
    created.on("error", (error) => {
      console.error("PostgreSQL pool error:", error.message);
    });
    globalForDb.rsvpsPool = created;
  }
  return globalForDb.rsvpsPool;
}

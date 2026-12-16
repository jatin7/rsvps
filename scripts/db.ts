/**
 * Database commands: npm run db:migrate | db:seed | db:reset
 *
 *   migrate                    apply pending migrations
 *   seed [--no-sample-data]    create the roles; locally, also a sample admin
 *   reset [--allow-remote]     drop everything, migrate, seed (local only)
 *
 * Reads DATABASE_URL from the environment or the .env files Next.js uses
 * (.env.local in development). Ticket 05 bundles this for the deploy step.
 */
import { loadEnvConfig } from "@next/env";
import { createDatabase } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { createPool } from "@/server/db/pool";
import { resetDatabase } from "@/server/db/reset";
import {
  describeDatabase,
  resetRefusal,
  sampleDataRefusal,
} from "@/server/db/safety";
import { seedDatabase } from "@/server/db/seed";
import { EnvError, parseDatabaseEnv } from "@/server/env";

const USAGE = "Usage: tsx scripts/db.ts <migrate | seed | reset> [options]";

async function main(argv: string[]): Promise<number> {
  const [command, ...flags] = argv;
  if (!command || !["migrate", "seed", "reset"].includes(command)) {
    console.error(USAGE);
    return 2;
  }

  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const settings = parseDatabaseEnv(process.env);
  const target = describeDatabase(settings.DATABASE_URL);

  if (command === "reset") {
    const refusal = resetRefusal({
      databaseUrl: settings.DATABASE_URL,
      nodeEnv: settings.NODE_ENV,
      allowRemote: flags.includes("--allow-remote"),
    });
    if (refusal) {
      console.error(refusal);
      return 1;
    }
  }

  const pool = createPool(settings.DATABASE_URL, 1);
  const database = createDatabase(pool);
  try {
    if (command === "reset") {
      await resetDatabase(database);
      console.log(`Reset ${target}: dropped all tables.`);
    }
    if (command === "migrate" || command === "reset") {
      await runMigrations(database);
      console.log(`Migrated ${target} to the latest version.`);
    }
    if (command === "seed" || command === "reset") {
      const skipSample = sampleDataRefusal({
        databaseUrl: settings.DATABASE_URL,
        nodeEnv: settings.NODE_ENV,
        requested: !flags.includes("--no-sample-data"),
      });
      const result = await seedDatabase(database, { sampleData: !skipSample });
      console.log(`Seeded ${target}: roles ${result.roles.join(", ")}.`);
      console.log(
        skipSample
          ? `No sample data: ${skipSample}`
          : "Sample admin: admin@rsvp.test (development only).",
      );
    }
    return 0;
  } finally {
    await pool.end();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof EnvError) {
      console.error(error.message);
    } else {
      console.error("Database command failed:", error);
    }
    process.exit(1);
  },
);

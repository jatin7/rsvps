// Throwaway PostgreSQL databases for the API tests (docs/testing.md).
//
// Per run:  global-setup.ts creates <run>_template, migrates and seeds it.
// Per file: setup-api.ts clones the template into its own database, so test
//           files running in parallel never share data.
// Per test: resetTables() empties every table except seeded reference data.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { sql } from "drizzle-orm";
import { createDatabase, type Database } from "@/server/db/client";
import { createPool } from "@/server/db/pool";
import { isLocalDatabase } from "@/server/db/safety";

declare module "vitest" {
  export interface ProvidedContext {
    testDatabase: { adminUrl: string; runId: string; template: string };
  }
}

export const TEST_DATABASE_PREFIX = "rsvps_test_";

/** Tables the seed fills. resetTables() keeps them; add new ones here. */
const REFERENCE_TABLES = ["role"];

/**
 * The PostgreSQL login the tests use to create and drop their databases.
 * It needs the CREATEDB permission. TEST_DATABASE_URL wins over
 * DATABASE_URL; each is read from the environment, then .env.test.local,
 * then .env.local. Only the server and login are used: the tests never
 * touch the database the URL names. The server must be local unless
 * TEST_DATABASE_ALLOW_REMOTE=1.
 */
export function adminDatabaseUrl(): string {
  const files = [".env.test.local", ".env.local"]
    .filter((file) => existsSync(file))
    .map(
      (file) => parseEnv(readFileSync(file, "utf8")) as Record<string, string>,
    );
  const read = (name: string) =>
    process.env[name] || files.find((values) => values[name])?.[name];

  const url = read("TEST_DATABASE_URL") ?? read("DATABASE_URL");
  if (!url) {
    throw new Error(
      "The API tests need PostgreSQL. Set TEST_DATABASE_URL or DATABASE_URL in the environment or in .env.local, for a login with the CREATEDB permission. See docs/testing.md.",
    );
  }
  if (!isLocalDatabase(url) && process.env.TEST_DATABASE_ALLOW_REMOTE !== "1") {
    throw new Error(
      `The API tests create and drop databases, so they only run against a PostgreSQL on this machine, not on ${new URL(url).hostname}. Set TEST_DATABASE_ALLOW_REMOTE=1 to allow another server.`,
    );
  }
  return url;
}

/** `url` pointing at another database on the same server. */
export function databaseUrlFor(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

/** Runs `work` on a one-connection pool, then closes it. */
export async function withDatabase<T>(
  url: string,
  work: (database: Database) => Promise<T>,
): Promise<T> {
  const pool = createPool(url, 1);
  try {
    return await work(createDatabase(pool));
  } finally {
    await pool.end();
  }
}

export function createEmptyDatabase(adminUrl: string, name: string) {
  return withDatabase(adminUrl, (db) =>
    db.execute(sql`create database ${sql.identifier(name)}`),
  );
}

export function cloneDatabase(
  adminUrl: string,
  name: string,
  template: string,
) {
  return withDatabase(adminUrl, (db) =>
    db.execute(
      sql`create database ${sql.identifier(name)} template ${sql.identifier(template)}`,
    ),
  );
}

export function dropDatabase(adminUrl: string, name: string) {
  return withDatabase(adminUrl, (db) =>
    db.execute(
      sql`drop database if exists ${sql.identifier(name)} with (force)`,
    ),
  );
}

/** Names of this server's test databases that start with `prefix`. */
export function listTestDatabases(adminUrl: string, prefix: string) {
  return withDatabase(adminUrl, async (db) => {
    const result = await db.execute<{ datname: string }>(
      sql`select datname from pg_database where starts_with(datname, ${prefix})`,
    );
    return result.rows.map((row) => row.datname);
  });
}

/** Empties every table except the reference data, between tests. */
export async function resetTables(db: Database): Promise<void> {
  const result = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables
        where schemaname = 'public' and tablename not in ${REFERENCE_TABLES}`,
  );
  const tables = result.rows.map((row) => sql.identifier(row.tablename));
  if (tables.length === 0) return;
  await db.execute(
    sql`truncate table ${sql.join(tables, sql`, `)} restart identity cascade`,
  );
}

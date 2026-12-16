// Runs once per `vitest run` for the API tests: builds a migrated, seeded
// template database that each test file clones, and drops everything the
// run created when it ends.
import { randomBytes } from "node:crypto";
import type { TestProject } from "vitest/node";
import { runMigrations } from "@/server/db/migrate";
import { seedDatabase } from "@/server/db/seed";
import {
  TEST_DATABASE_PREFIX,
  adminDatabaseUrl,
  createEmptyDatabase,
  databaseUrlFor,
  dropDatabase,
  listTestDatabases,
  withDatabase,
} from "./test-database";

/** Leftovers from crashed runs older than this are dropped at start-up. */
const STALE_AFTER_SECONDS = 2 * 60 * 60;

export default async function setup(project: TestProject) {
  const adminUrl = adminDatabaseUrl();
  const startedAt = Math.floor(Date.now() / 1000);
  const runId = `${TEST_DATABASE_PREFIX}${startedAt}_${randomBytes(3).toString("hex")}`;
  const template = `${runId}_template`;

  await dropStaleDatabases(adminUrl, startedAt);

  await createEmptyDatabase(adminUrl, template);
  await withDatabase(databaseUrlFor(adminUrl, template), async (db) => {
    await runMigrations(db);
    await seedDatabase(db, { sampleData: false });
  });

  project.provide("testDatabase", { adminUrl, runId, template });

  return async () => {
    for (const name of await listTestDatabases(adminUrl, runId)) {
      await dropDatabase(adminUrl, name);
    }
  };
}

async function dropStaleDatabases(adminUrl: string, now: number) {
  for (const name of await listTestDatabases(adminUrl, TEST_DATABASE_PREFIX)) {
    const created = Number(
      name.slice(TEST_DATABASE_PREFIX.length).split("_")[0],
    );
    if (Number.isFinite(created) && now - created > STALE_AFTER_SECONDS) {
      await dropDatabase(adminUrl, name);
    }
  }
}

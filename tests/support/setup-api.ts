// Runs before each API test file, in that file's worker. Gives the file its
// own database cloned from the run's template, points the app at it, and
// installs the recording email adapter.
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, inject } from "vitest";
import { db } from "@/server/db/client";
import { closePool } from "@/server/db/pool";
import { setEmailPort } from "@/server/email";
import { outbox } from "./email";
import {
  cloneDatabase,
  databaseUrlFor,
  dropDatabase,
  resetTables,
} from "./test-database";

const { adminUrl, runId, template } = inject("testDatabase");
const name = `${runId}_${process.env.VITEST_POOL_ID ?? "0"}_${randomBytes(3).toString("hex")}`;

await cloneDatabase(adminUrl, name, template);

// The app reads its settings on first use, after this point.
process.env.DATABASE_URL = databaseUrlFor(adminUrl, name);
// Each test file keeps its uploaded files in its own folder (ADR-017).
const storageDir = mkdtempSync(path.join(tmpdir(), "rsvps-storage-"));
process.env.STORAGE_DIR = storageDir;
process.env.APP_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "api-tests-only-secret-0123456789abcdef";

setEmailPort(outbox);

beforeEach(async () => {
  await resetTables(db());
  outbox.clear();
});

afterAll(async () => {
  await closePool();
  rmSync(storageDir, { recursive: true, force: true });
  await dropDatabase(adminUrl, name);
});

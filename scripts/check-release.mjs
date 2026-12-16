// Tries the release bundle the way the server runs it: migrate and seed a
// database with migrate/index.mjs, start server.js, and check that
// /api/health reports this release and a working database. CI runs it on
// every pull request. Locally, after `npm run build` and
// `npm run release:bundle`:
//
//   DATABASE_URL=postgres://... node scripts/check-release.mjs --id <sha>
//
// Use a throwaway database: the check migrates and seeds it.
import { execFileSync, spawn } from "node:child_process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    id: { type: "string" },
    port: { type: "string", default: "3100" },
  },
});
const id =
  values.id ??
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const port = values.port;
const dir = "dist/release";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL to a throwaway database for the check.");
  process.exit(2);
}

// What the systemd unit and /opt/rsvps/.env give the app on the server.
// APP_VERSION is left out: the release's .env.production sets it.
const env = { ...process.env, NODE_ENV: "production" };
delete env.APP_VERSION;
env.APP_URL ??= `http://127.0.0.1:${port}`;
env.BETTER_AUTH_SECRET ??= "release-check-only-not-a-real-secret-0000";

const run = (...args) =>
  execFileSync(process.execPath, args, { cwd: dir, env, stdio: "inherit" });
run("migrate/index.mjs", "migrate");
run("migrate/index.mjs", "seed", "--no-sample-data");

const server = spawn(process.execPath, ["server.js"], {
  cwd: dir,
  env: { ...env, PORT: port, HOSTNAME: "127.0.0.1" },
  stdio: "inherit",
});
const base = `http://127.0.0.1:${port}`;

async function check() {
  let health;
  for (let attempt = 0; attempt < 30 && !health; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    health = await fetch(`${base}/api/health`).catch(() => undefined);
  }
  if (!health) throw new Error("server.js did not answer within 30 seconds.");

  const body = await health.json();
  const problems = [];
  if (health.status !== 200) problems.push(`status ${health.status}`);
  if (body.app?.version !== id)
    problems.push(`version ${body.app?.version}, expected ${id}`);
  if (body.db?.status !== "ok") problems.push(`database ${body.db?.status}`);

  const unknown = await fetch(`${base}/api/v1/no-such-endpoint`);
  if (unknown.status !== 404)
    problems.push(`unknown endpoint ${unknown.status}`);

  if (problems.length > 0) throw new Error(problems.join("; "));
  console.log(`Release ${id} works: health ok, database ok, JSON 404.`);
}

try {
  await check();
} catch (error) {
  console.error(`Release check failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  server.kill();
}

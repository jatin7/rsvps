// Builds the release bundle that the deploy job ships to the server
// (ADR-001, docs/deploy.md). Run `npm run build` first.
//
//   node scripts/build-release.mjs [--id <commit sha>]
//
// Output:
//   dist/release/             the Next.js standalone server, plus
//     migrate/index.mjs       the database commands (scripts/db.ts, bundled)
//     drizzle/                the migrations
//     .env.production         APP_VERSION=<id>, nothing else
//   dist/rsvps-release.tar.gz the same folder, packed
//
// The id defaults to the current commit. It becomes APP_VERSION, which
// /api/health reports, so the deploy can check the new release is the one
// answering.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  readdirSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const { values } = parseArgs({ options: { id: { type: "string" } } });
const id =
  values.id ??
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (!/^[0-9a-f]{7,40}$/.test(id)) {
  console.error(`The release id must be a commit sha, not "${id}".`);
  process.exit(2);
}

const standalone = ".next/standalone";
if (!existsSync(`${standalone}/server.js`)) {
  console.error(`${standalone}/server.js is missing. Run npm run build first.`);
  process.exit(1);
}

const out = "dist/release";
rmSync("dist", { recursive: true, force: true });
// verbatimSymlinks keeps links as the build made them. Without it, cpSync
// rewrites relative links as absolute paths into this machine's checkout,
// which don't exist on the server (Next.js links external packages such as
// pg from .next/node_modules).
cpSync(standalone, out, { recursive: true, verbatimSymlinks: true });

// The server unpacks the release somewhere else, so every link must stay
// inside it and point at something that exists.
const root = path.resolve(out);
const badLinks = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isSymbolicLink())
  .map((entry) => path.join(entry.parentPath, entry.name))
  .filter((link) => {
    const target = readlinkSync(link);
    const resolved = path.resolve(path.dirname(link), target);
    return (
      path.isAbsolute(target) ||
      path.relative(root, resolved).startsWith("..") ||
      !existsSync(resolved)
    );
  });
if (badLinks.length > 0) {
  console.error("These links would break once the release is unpacked:");
  for (const link of badLinks) {
    console.error(`  ${path.relative(out, link)} -> ${readlinkSync(link)}`);
  }
  process.exit(1);
}

// Secrets live only in /opt/rsvps/.env on the server. Refuse to ship any
// .env file the build may have picked up.
const envFiles = readdirSync(out).filter((name) => name.startsWith(".env"));
if (envFiles.length > 0) {
  console.error(`Refusing to ship ${envFiles.join(", ")} in the release.`);
  process.exit(1);
}

// The database commands, for the deploy step: node migrate/index.mjs migrate
await build({
  entryPoints: ["scripts/db.ts"],
  outfile: `${out}/migrate/index.mjs`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Optional drivers pg never loads on Node.js.
  external: ["pg-native", "cloudflare:sockets"],
  // Bundled CommonJS packages (pg, @next/env) still use require() and
  // __dirname, which ES modules don't have.
  banner: {
    js: [
      "import { createRequire } from 'node:module';",
      "const require = createRequire(import.meta.url);",
      "const __filename = import.meta.filename;",
      "const __dirname = import.meta.dirname;",
    ].join(" "),
  },
  logLevel: "warning",
});
cpSync("drizzle", `${out}/drizzle`, { recursive: true });

writeFileSync(
  `${out}/.env.production`,
  [
    "# Written by scripts/build-release.mjs: the release id, nothing else.",
    "# Secrets are in /opt/rsvps/.env on the server.",
    `APP_VERSION=${id}`,
    "",
  ].join("\n"),
);

execFileSync("tar", ["-czf", "dist/rsvps-release.tar.gz", "-C", out, "."], {
  stdio: "inherit",
});
console.log(`Release ${id}: dist/release and dist/rsvps-release.tar.gz.`);

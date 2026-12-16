// Runs after `npm run build`. The standalone server does not include the
// static assets, so copy them in; then `node .next/standalone/server.js`
// (npm start) serves the complete app. The release bundle (ticket 05) is
// this folder.
import { cpSync, existsSync } from "node:fs";

const out = ".next/standalone";
if (!existsSync(out)) {
  console.error(
    `${out} is missing. Is output: "standalone" set in next.config.ts?`,
  );
  process.exit(1);
}
cpSync(".next/static", `${out}/.next/static`, { recursive: true });
if (existsSync("public"))
  cpSync("public", `${out}/public`, { recursive: true });
console.log(`Copied static assets into ${out}.`);

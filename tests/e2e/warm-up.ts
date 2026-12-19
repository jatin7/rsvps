import { PAGES } from "./pages";

// `next dev` compiles each page the first time it is requested, and
// requests made while it compiles can be aborted. Visiting every page once,
// one at a time, before the tests start keeps the parallel run steady.
export default async function warmUp(): Promise<void> {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3100";
  const extra = ["/reset-password?token=warm", "/verify-email?token=warm"];
  for (const path of [...PAGES.map((p) => p.path), ...extra]) {
    await fetch(new URL(path, base)).catch(() => undefined);
  }
}

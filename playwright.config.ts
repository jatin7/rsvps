import { defineConfig, devices } from "@playwright/test";

// Browser tests (ADR-015): accessibility checks on the real pages, in a real
// browser. They run against `next dev`, because /styleguide is not served in
// production builds. `npm run test:e2e` starts the server itself.
const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/warm-up.ts",
  fullyParallel: true,
  // One `next dev` server answers every worker; more than two make its
  // page loads time out at random.
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      APP_URL: `http://localhost:${PORT}`,
      DATABASE_URL:
        process.env.DATABASE_URL ?? "postgres://unused@localhost:5432/unused",
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ??
        "e2e-only-secret-not-used-for-anything-0123456789",
    },
  },
});

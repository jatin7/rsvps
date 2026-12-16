/**
 * Runs once when the server starts, before it accepts requests.
 * Validates the environment and stops the process if anything is wrong.
 */
export async function register() {
  // `next build` needs no runtime secrets; the check runs when the server starts.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { runStartupChecks } = await import("@/server/startup");
    runStartupChecks();
  }
}

import { env, EnvError } from "@/server/env";

/** Node.js-only startup checks, called from instrumentation.ts. */
export function runStartupChecks(): void {
  try {
    env();
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`\n${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

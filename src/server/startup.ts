import { env, EnvError } from "@/server/env";
import { setEmailPort } from "@/server/email";
import { createEmailPort } from "@/server/email/factory";

/** Node.js-only startup checks, called from instrumentation.ts. */
export function runStartupChecks(): void {
  try {
    const settings = env();
    setEmailPort(createEmailPort(settings));
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`\n${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

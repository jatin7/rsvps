/**
 * Sends one test email through the app's email port, to check the setup:
 *
 *   npm run email:test -- you@example.test
 *
 * In development it lands in Mailpit (http://localhost:8025). Uses the same
 * settings as the app (.env.local), so with SMTP_HOST set it goes there.
 */
import { loadEnvConfig } from "@next/env";

async function main(argv: string[]): Promise<number> {
  const [to] = argv;
  if (!to?.includes("@")) {
    console.error("Usage: npm run email:test -- <address>");
    return 2;
  }
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const { env } = await import("@/server/env");
  const { emailPort } = await import("@/server/email");

  const settings = env();
  const result = await emailPort().send({
    to,
    template: "verify-email",
    data: {
      name: "Test",
      verifyUrl: `${settings.APP_URL}/verify-email?token=test-only`,
    },
    idempotencyKey: `email-test:${Date.now()}`,
  });
  console.log(`Email ${result.status}.`);
  return result.status === "sent" ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    // The message names the setting at fault, never its value.
    console.error(
      "Email test failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    process.exit(1);
  },
);

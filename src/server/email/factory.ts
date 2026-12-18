import type { Env } from "@/server/env";
import type { EmailPort } from "./port";
import { SmtpEmailPort } from "./smtp";
import { UnconfiguredEmailPort } from "./unconfigured";

/** Mailpit's default SMTP address (docs/email.md). */
const MAILPIT = { host: "127.0.0.1", port: 1025 } as const;

/**
 * Picks the adapter from the settings. The API tests don't use this: they
 * install the recording adapter themselves.
 *   SMTP_HOST set        SMTP, to that server
 *   development, none    SMTP, to Mailpit on this machine
 *   otherwise            an adapter that reports "failed" (server still starts)
 */
export function createEmailPort(env: Env): EmailPort {
  const from = env.EMAIL_FROM;
  if (env.SMTP_HOST) {
    return SmtpEmailPort.fromSettings({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? (env.SMTP_SECURE ? 465 : 587),
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
      from,
    });
  }
  if (env.NODE_ENV === "development") {
    return SmtpEmailPort.fromSettings({
      ...MAILPIT,
      secure: false,
      from,
    });
  }
  return new UnconfiguredEmailPort();
}

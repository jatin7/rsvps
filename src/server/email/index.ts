import type { EmailPort } from "./port";

export type { EmailMessage, EmailPort, EmailSendResult } from "./port";

let configured: EmailPort | undefined;

/** The adapter the app sends email through. */
export function emailPort(): EmailPort {
  if (!configured) {
    throw new Error(
      "No email adapter is configured. Ticket 07 adds the development and production adapters.",
    );
  }
  return configured;
}

/** Chooses the adapter: at server start-up, or per test file in the API tests. */
export function setEmailPort(port: EmailPort): void {
  configured = port;
}

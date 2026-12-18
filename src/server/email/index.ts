import { env } from "@/server/env";
import { createEmailPort } from "./factory";
import type { EmailPort } from "./port";

export type { EmailMessage, EmailPort, EmailSendResult } from "./port";

// Next.js can load this file once for server start-up and again for route
// handlers; a global keeps them on the same adapter.
const slot = Symbol.for("rsvps.emailPort");
const holder = globalThis as unknown as { [slot]?: EmailPort };

/**
 * The adapter the app sends email through: the one chosen at server start-up
 * (or by a test), else the one the settings call for.
 */
export function emailPort(): EmailPort {
  holder[slot] ??= createEmailPort(env());
  return holder[slot];
}

/** Chooses the adapter: at server start-up, or per test file in the API tests. */
export function setEmailPort(port: EmailPort): void {
  holder[slot] = port;
}

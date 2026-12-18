/**
 * Outbound email: the app's one external dependency (spec, "The seam").
 * Application code sends through this interface only, never a provider SDK.
 * Adapters: memory.ts (tests), smtp.ts (Mailpit in development, any SMTP
 * provider in production), unconfigured.ts. Templates: templates.ts.
 */
export interface EmailMessage {
  to: string;
  /** Which email to send: a name from templates.ts, e.g. "verify-email". */
  template: string;
  /** Values the template needs. No secrets beyond what the email must carry. */
  data: Record<string, unknown>;
  /** Same key, same email: lets an adapter avoid sending twice. */
  idempotencyKey: string;
}

export interface EmailSendResult {
  status: "sent" | "failed";
  providerMessageId?: string;
}

export interface EmailPort {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

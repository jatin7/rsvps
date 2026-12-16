/**
 * Outbound email: the app's one external dependency (spec, "The seam").
 * Application code sends through this interface only, never a provider SDK.
 * The shape follows ticket 07, which adds the templates and the dev and
 * production adapters.
 */
export interface EmailMessage {
  to: string;
  /** Which email to send, e.g. "verify-email". Ticket 07 defines the list. */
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

import type { EmailMessage, EmailPort, EmailSendResult } from "./port";

/**
 * Used when no SMTP server is set (SMTP_HOST). The server still starts, so a
 * deploy without email settings doesn't fail; sending reports "failed" and
 * says why, once.
 */
export class UnconfiguredEmailPort implements EmailPort {
  private warned = false;

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.warned) {
      this.warned = true;
      console.error(
        `Email "${message.template}" was not sent: SMTP_HOST is not set (docs/email.md).`,
      );
    }
    return { status: "failed" };
  }
}

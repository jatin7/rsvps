// SMTP adapter: the development adapter (Mailpit on this machine) and the
// production adapter for any provider that offers SMTP. A provider with its
// own API gets its own adapter later (ticket 36); this file is the only one
// that imports nodemailer, and application code never imports either.
import { createHash } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import type { EmailMessage, EmailPort, EmailSendResult } from "./port";
import { renderEmail } from "./templates";

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  /** The sender, e.g. `RSVP <no-reply@example.com>`. */
  from: string;
}

const REMEMBERED_KEYS = 1000;

export class SmtpEmailPort implements EmailPort {
  // Keys already sent by this process, so a repeated call sends nothing.
  // The job queue's unique key (ADR-013) covers restarts.
  private readonly delivered = new Map<string, string | undefined>();

  constructor(
    private readonly transport: Pick<Transporter, "sendMail">,
    private readonly from: string,
  ) {}

  static fromSettings(settings: SmtpSettings): SmtpEmailPort {
    const transport = nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth:
        settings.user && settings.password
          ? { user: settings.user, pass: settings.password }
          : undefined,
    });
    return new SmtpEmailPort(transport, settings.from);
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.delivered.has(message.idempotencyKey)) {
      return {
        status: "sent",
        providerMessageId: this.delivered.get(message.idempotencyKey),
      };
    }

    // A bad template or bad data is a bug: let it throw to the caller.
    const rendered = renderEmail(message.template, message.data);

    try {
      const info = await this.transport.sendMail({
        from: this.from,
        to: message.to,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        messageId: messageIdFor(message.idempotencyKey, this.from),
      });
      this.remember(message.idempotencyKey, info.messageId);
      return { status: "sent", providerMessageId: info.messageId };
    } catch (error) {
      // Log what went wrong, never to whom or what the email carried.
      const code = (error as { code?: unknown }).code;
      console.error(
        `Email "${message.template}" was not sent (${typeof code === "string" ? code : "error"}).`,
      );
      return { status: "failed" };
    }
  }

  private remember(key: string, providerMessageId: string | undefined) {
    this.delivered.set(key, providerMessageId);
    if (this.delivered.size > REMEMBERED_KEYS) {
      this.delivered.delete(this.delivered.keys().next().value!);
    }
  }
}

/**
 * The same key always gives the same Message-ID, so a receiving server can
 * recognise a duplicate. It is a hash: the key itself isn't exposed.
 */
export function messageIdFor(idempotencyKey: string, from: string): string {
  const domain = /@([^>\s]+)>?\s*$/.exec(from)?.[1] ?? "localhost";
  const id = createHash("sha256")
    .update(idempotencyKey)
    .digest("hex")
    .slice(0, 32);
  return `<${id}@${domain}>`;
}

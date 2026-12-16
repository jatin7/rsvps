import type { EmailMessage, EmailPort, EmailSendResult } from "./port";

/**
 * Records every message instead of sending it. The API tests use it so
 * they can check what the app handed to the email port.
 */
export class MemoryEmailPort implements EmailPort {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push(structuredClone(message));
    return { status: "sent", providerMessageId: `memory-${this.sent.length}` };
  }

  /** Messages sent to `address`, compared without regard to case. */
  to(address: string): EmailMessage[] {
    const wanted = address.toLowerCase();
    return this.sent.filter((message) => message.to.toLowerCase() === wanted);
  }

  clear(): void {
    this.sent.length = 0;
  }
}

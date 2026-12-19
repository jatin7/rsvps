import { emailPort, type EmailMessage } from "./index";

/**
 * Sends an email without making the request wait for it. Endpoints that must
 * answer alike for known and unknown addresses use this: a send that happens
 * only for real accounts would otherwise be a timing difference. A failure is
 * logged (the template only, never the address) and never reaches the caller.
 */
export function sendInBackground(message: EmailMessage): void {
  void emailPort()
    .send(message)
    .catch(() => {
      console.error(`Email "${message.template}" could not be sent.`);
    });
}

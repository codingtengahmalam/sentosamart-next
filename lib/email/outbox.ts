import type { EmailMessage, EmailSender } from "./types";

export type Outbox = EmailSender & {
  /** Every email sent so far, oldest first. */
  messages: EmailMessage[];
  /** Emails sent to one address. */
  to(address: string): EmailMessage[];
  clear(): void;
  /** Makes the next `count` sends fail, as an unreachable email service would. */
  failNext(count: number): void;
  /** Number of send attempts, including failed ones. */
  attempts: number;
};

/** In-memory stand-in for the email service, used by tests. */
export function createOutbox(): Outbox {
  let failures = 0;
  const outbox: Outbox = {
    messages: [],
    attempts: 0,
    async send(message) {
      outbox.attempts += 1;
      if (failures > 0) {
        failures -= 1;
        throw new Error("Email service unavailable");
      }
      outbox.messages.push(message);
    },
    to(address) {
      return outbox.messages.filter((m) => m.to.includes(address));
    },
    clear() {
      outbox.messages.length = 0;
      outbox.attempts = 0;
      failures = 0;
    },
    failNext(count) {
      failures = count;
    },
  };
  return outbox;
}

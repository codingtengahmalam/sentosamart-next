export type EmailAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
};

/** One email as the app composes it. `to` holds plain addresses. */
export type EmailMessage = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
};

/**
 * The single way the app sends email. Resend in dev and production
 * (`resend.ts`); tests swap in an in-memory outbox. A rejected promise means
 * the email was not sent.
 */
export type EmailSender = {
  send(message: EmailMessage): Promise<void>;
};

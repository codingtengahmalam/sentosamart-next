import type { EmailSender } from "./types";

/**
 * Development fallback when no Resend key is configured: prints each email
 * (recipients, subject and the plain-text body with its links) to the log.
 */
export function createConsoleSender(): EmailSender {
  return {
    async send(message) {
      console.info(
        [
          "── email (RESEND_API_KEY not set, not sent) ──",
          `To: ${message.to.join(", ")}`,
          `Subject: ${message.subject}`,
          ...(message.attachments?.map((a) => `Attachment: ${a.filename}`) ?? []),
          "",
          message.text,
          "──────────────────────────────────────────────",
        ].join("\n"),
      );
    },
  };
}

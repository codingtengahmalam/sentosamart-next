import { Resend } from "resend";

import type { EmailSender } from "./types";

/**
 * Sends through Resend's API. `from` must be on a Resend-verified domain
 * (docs/design/README.md: never `@sentosamart.example`).
 */
export function createResendSender({
  apiKey,
  from,
}: {
  apiKey: string;
  from: string;
}): EmailSender {
  const resend = new Resend(apiKey);
  return {
    async send(message) {
      const { error } = await resend.emails.send({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: message.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType,
        })),
      });
      if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
    },
  };
}

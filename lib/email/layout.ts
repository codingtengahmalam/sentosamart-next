import type { EmailAttachment, EmailMessage } from "./types";

/** Badge colours of board 12. */
export type EmailBadgeTone = "negative" | "info" | "warning" | "brand";

const BADGE: Record<EmailBadgeTone, { fg: string; bg: string }> = {
  negative: { fg: "#b00909", bg: "#fdeded" },
  info: { fg: "#0049b8", bg: "#ecf3fe" },
  warning: { fg: "#855f00", bg: "#fff9eb" },
  brand: { fg: "#0f5c6b", bg: "#e4f1f3" },
};

export type EmailContent = {
  to: string[];
  subject: string;
  badge: { label: string; tone: EmailBadgeTone };
  title: string;
  intro: string;
  /** Key-value rows ("Toko · SM Bekasi Timur"). */
  rows?: { label: string; value: string }[];
  /** A file attached to the email, listed above the button. */
  attachment?: EmailAttachment & { sizeLabel?: string };
  action?: { label: string; href: string };
  /** Small grey line at the bottom ("Alert ini tidak dikirim ulang ..."). */
  footnote?: string;
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const FONT = "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/**
 * The shared email layout (board 12): logo and badge, title, intro, rows,
 * an optional attachment, a button and a footnote. Inline styles only, so it
 * renders in mail clients.
 */
export function renderEmail(content: EmailContent): EmailMessage {
  const e = escapeHtml;
  const badge = BADGE[content.badge.tone];
  const rows = (content.rows ?? [])
    .map(
      (row) => `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #e5e5e5;color:#525252;font-size:14px;">${e(row.label)}</td>
          <td style="padding:10px 0;border-bottom:1px solid #e5e5e5;color:#171717;font-size:14px;font-weight:600;text-align:right;">${e(row.value)}</td>
        </tr>`,
    )
    .join("");
  const attachment = content.attachment
    ? `
      <div style="margin-top:16px;border:1px solid #e5e5e5;border-radius:8px;padding:12px 16px;">
        <div style="color:#0f5c6b;font-size:14px;font-weight:600;text-decoration:underline;">${e(content.attachment.filename)}</div>
        <div style="color:#737373;font-size:12px;">PDF${content.attachment.sizeLabel ? ` · ${e(content.attachment.sizeLabel)}` : ""}</div>
      </div>`
    : "";
  const action = content.action
    ? `
      <div style="margin-top:20px;">
        <a href="${e(content.action.href)}" style="display:inline-block;background:#0f5c6b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 14px;border-radius:7px;">${e(content.action.label)}</a>
      </div>`
    : "";
  const footnote = content.footnote
    ? `<p style="margin:20px 0 0;color:#737373;font-size:12px;">${e(content.footnote)}</p>`
    : "";

  const html = `<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px;background:#f8f8f7;font-family:${FONT};color:#171717;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px;padding:24px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>
        <td style="vertical-align:middle;">
          <span style="display:inline-block;width:28px;height:28px;border-radius:14px;background:#0f5c6b;color:#ffffff;font-weight:700;font-size:16px;line-height:28px;text-align:center;vertical-align:middle;">S</span>
          <span style="font-size:14px;font-weight:600;vertical-align:middle;margin-left:8px;">Sentosa Mart</span>
        </td>
        <td style="text-align:right;vertical-align:middle;">
          <span style="display:inline-block;background:${badge.bg};color:${badge.fg};font-size:12px;padding:2px 10px;border-radius:999px;">${e(content.badge.label)}</span>
        </td>
      </tr>
    </table>
    <h1 style="margin:20px 0 6px;font-size:20px;line-height:28px;font-weight:700;">${e(content.title)}</h1>
    <p style="margin:0 0 12px;color:#525252;font-size:14px;">${e(content.intro)}</p>
    ${rows ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>` : ""}
    ${attachment}
    ${action}
    ${footnote}
  </div>
</body>
</html>`;

  const text = [
    `Sentosa Mart · ${content.badge.label}`,
    "",
    content.title,
    content.intro,
    "",
    ...(content.rows ?? []).map((row) => `${row.label}: ${row.value}`),
    ...(content.attachment ? ["", `Lampiran: ${content.attachment.filename}`] : []),
    ...(content.action ? ["", `${content.action.label}: ${content.action.href}`] : []),
    ...(content.footnote ? ["", content.footnote] : []),
  ].join("\n");

  return {
    to: content.to,
    subject: content.subject,
    html,
    text,
    attachments: content.attachment
      ? [
          {
            filename: content.attachment.filename,
            content: content.attachment.content,
            contentType: content.attachment.contentType,
          },
        ]
      : undefined,
  };
}

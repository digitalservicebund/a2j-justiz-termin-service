import type { Attachment } from "nodemailer/lib/mailer/index.js";

import { requireEnv } from "../infra/env.ts";
import { log, logAudit } from "../infra/logging.ts";
import { requireSecret } from "../infra/secrets.ts";
import { createSmtpTransport } from "../infra/smtp.ts";
import { PRODUCT_NAME } from "../web/page-meta.ts";

type Rendered = { subject: string; text: string; html: string; attachments: Attachment[] };

type Message = {
  to: string;
  render: (context: { from: string }) => Rendered;
};

// Which mail the app sent, for the audit log. The magic link for signing in is not audited.
export type EmailKind =
  | "invitation"
  | "termin-created"
  | "answer-received"
  | "survey-finished"
  | "termin-selected"
  | "deadline-reminder"
  | "deadline-reached";

// Who caused the mail and what it is about, with ids only. participantId names the guest the mail
// is about or goes to, if any.
export type EmailAudit = {
  kind: EmailKind;
  actorId: string;
  appointmentId: string;
  participantId?: string;
};

// Records in the audit log that a mail went out or failed, like `participant.invited` does for the
// ERV. Never the address: ids only.
export function auditEmail({ participantId, ...audit }: EmailAudit, sent: boolean): void {
  logAudit("email.sent", {
    ...audit,
    ...(participantId ? { participantId } : {}),
    status: sent ? "sent" : "failed",
  });
}

type Delivery = {
  to: string;
  audit: EmailAudit;
  // The full URL of the page the mail links to, built from BASE_URL.
  link: (baseUrl: string) => string;
  // What went wrong, for the log.
  failure: string;
  // baseUrl is BASE_URL, for mails that link to more than one page.
  render: (context: { url: string; from: string; baseUrl: string }) => Rendered;
};

// Sends one mail from the SMTP account, under the product name so mail clients do not show the
// local part of the address ("info") as the sender. Throws when it does not go out.
export async function sendEmail({ to, render }: Message): Promise<void> {
  const from = requireSecret("smtp", "SMTP_USER");
  const { subject, text, html, attachments } = render({ from });
  const transport = createSmtpTransport();
  try {
    await transport.sendMail({
      from: { name: PRODUCT_NAME, address: from },
      to: to.trim().toLowerCase(),
      subject,
      text,
      html,
      attachments,
    });
  } finally {
    transport.close();
  }
}

// Mails someone about an appointment, with a link into the app, and records it in the audit log.
// A mail problem never undoes what triggered it, so failures are logged, not thrown.
export async function deliverEmail({
  to,
  audit,
  link,
  failure,
  render,
}: Delivery): Promise<boolean> {
  let sent = false;
  try {
    const baseUrl = requireEnv("BASE_URL");
    const url = link(baseUrl);
    await sendEmail({ to, render: ({ from }) => render({ url, from, baseUrl }) });
    sent = true;
  } catch (error) {
    const { appointmentId, participantId } = audit;
    log.error({ err: error, appointmentId, ...(participantId ? { participantId } : {}) }, failure);
  }
  auditEmail(audit, sent);
  return sent;
}

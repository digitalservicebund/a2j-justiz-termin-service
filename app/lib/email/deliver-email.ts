import type { Attachment } from "nodemailer/lib/mailer/index.js";

import { requireEnv } from "../infra/env.ts";
import { log, logAudit } from "../infra/logging.ts";
import { requireSecret } from "../infra/secrets.ts";
import { createSmtpTransport } from "../infra/smtp.ts";
import { PRODUCT_NAME } from "../web/page-meta.ts";

type Rendered = { subject: string; text: string; html: string; attachments: Attachment[] };

type Message = {
  to: string;
  // A UUID that names the mail: it becomes the local part of its Message-ID, which a bounce quotes
  // (see bounce-report.ts). Without it, nodemailer makes up a Message-ID.
  messageId?: string;
  render: (context: { from: string }) => Rendered;
};

// Which mail the app sent, for the audit log. The magic link for signing in is recorded as
// auth.magic-link-sent instead (auth.server.ts).
export type EmailKind =
  | "invitation"
  // No longer sent: the judge got it on creating a Terminanfrage. Older audit entries keep it.
  | "termin-created"
  | "answer-received"
  | "survey-finished"
  | "termin-selected"
  | "deadline-reminder"
  | "deadline-reached"
  | "delivery-failed";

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
  // See Message.
  messageId?: string;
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
//
// Logs the Message-ID it went out with and the server's reply, which may name the server's own id
// for the mail ("queued as …"). A bounce that matches no mail logs the Message-ID it quotes (see
// email-bounces.ts); the two show whether the server kept ours.
export async function sendEmail({ to, messageId, render }: Message): Promise<void> {
  const from = requireSecret("smtp", "SMTP_USER");
  const { subject, text, html, attachments } = render({ from });
  const transport = createSmtpTransport();
  try {
    const info = await transport.sendMail({
      ...(messageId ? { messageId: `<${messageId}@${domainOf(from)}>` } : {}),
      from: { name: PRODUCT_NAME, address: from },
      to: to.trim().toLowerCase(),
      subject,
      text,
      html,
      attachments,
    });
    // Optional chaining: logging must never turn a mail that went out into a failure.
    log.info(
      {
        messageId: info?.messageId,
        smtpResponse: withoutAddresses(info?.response, info?.messageId),
      },
      "E-mail sent",
    );
  } finally {
    transport.close();
  }
}

const domainOf = (address: string) => address.slice(address.lastIndexOf("@") + 1);

// The server's reply, such as "250 2.0.0 Ok: queued as 4Xyz", for the log. A server may name the
// recipient in it, so anything that looks like an address goes, except the Message-ID.
function withoutAddresses(response: unknown, messageId: unknown): string | undefined {
  if (typeof response !== "string") return undefined;
  const keep = typeof messageId === "string" ? messageId.replace(/^<|>$/g, "") : undefined;
  return response
    .replace(/[^\s<>@:;,"']+@[^\s<>:;,"']+/g, (match) => (match === keep ? match : "[address]"))
    .slice(0, 200);
}

// Mails someone about an appointment, with a link into the app, and records it in the audit log.
// A mail problem never undoes what triggered it, so failures are logged, not thrown.
export async function deliverEmail({
  to,
  messageId,
  audit,
  link,
  failure,
  render,
}: Delivery): Promise<boolean> {
  let sent = false;
  try {
    const baseUrl = requireEnv("BASE_URL");
    const url = link(baseUrl);
    await sendEmail({ to, messageId, render: ({ from }) => render({ url, from, baseUrl }) });
    sent = true;
  } catch (error) {
    const { appointmentId, participantId } = audit;
    log.error({ err: error, appointmentId, ...(participantId ? { participantId } : {}) }, failure);
  }
  auditEmail(audit, sent);
  return sent;
}

import { randomUUID } from "node:crypto";

import { courtName } from "../../core/domain/court/court.ts";
import { requireEnv } from "../infra/env.ts";
import type { ErvVersandClient } from "../infra/erv-versand/erv-versand-client.ts";
import { isSafeId } from "../infra/erv-versand/erv-versand-messages.ts";
import { log, logAudit, SYSTEM_ACTOR } from "../infra/logging.ts";
import { surveyUrl } from "../web/paths.ts";
import { ERV_INVITATION_FILE_NAME, ervInvitationMessage } from "./erv-invitation-message.ts";
import { renderErvInvitationPdf } from "./erv-invitation-pdf.ts";

type ErvReminder = {
  appointmentId: string;
  participantId: string;
  safeId: string;
  // The guest's name, if the judge gave one.
  name: string | null;
  aktenzeichen: string;
  // The court of the Terminanfrage, as a code of GDS.Gerichte or F-TEST: the sender of the XJustiz
  // message, and named in the PDF. Older Terminanfragen have none.
  courtCode: string | null;
  // The Rückmeldedatum: today.
  responseDeadline: Temporal.PlainDate;
  // The guest's personal survey token.
  token: string;
  // Ties the reply of the Basisdienst to the recorded reminder.
  correlationId: string;
  now: Temporal.Instant;
};

const base64 = (content: string | Buffer) => Buffer.from(content).toString("base64");

// Hands a guest's reminder on the day of the Rückmeldedatum to the Basisdienst: ERV Versand, like
// sendErvInvitation does with the invitation: an XJustiz message with the reminder PDF, which holds
// the personal survey link. The daily job sends it through its own client, which consumes no
// replies; the reply comes to the server with the same correlation ID. Returns false when it could
// not be handed over, and logs why. Records the hand-over in the audit log. Logs name ids only.
export async function sendErvReminder(
  client: ErvVersandClient,
  {
    appointmentId,
    participantId,
    safeId,
    name,
    aktenzeichen,
    courtCode,
    responseDeadline,
    token,
    correlationId,
    now,
  }: ErvReminder,
): Promise<boolean> {
  const ids = { appointmentId, participantId, correlationId };
  // Pending until the reply settles it, or failed if it was not handed over.
  const audit = (status: "pending" | "failed") =>
    logAudit("erv.sent", { actorId: SYSTEM_ACTOR, kind: "deadline-reminder", ...ids, status });
  if (!isSafeId(safeId)) {
    log.warn(ids, "ERV reminder not sent: not a SAFE-ID");
    audit("failed");
    return false;
  }

  try {
    const xml = ervInvitationMessage({
      aktenzeichen,
      courtCode,
      recipient: name ?? safeId,
      messageId: randomUUID(),
      documentId: randomUUID(),
      version: process.env.COMMIT_SHA || "local",
      now,
      reminder: true,
    });
    const pdf = await renderErvInvitationPdf({
      aktenzeichen,
      court: courtName(courtCode) ?? null,
      name,
      responseDeadline,
      slots: [],
      surveyUrl: surveyUrl(requireEnv("BASE_URL"), token),
      reminder: true,
    });
    log.info(ids, "ERV reminder handing over");
    await client.sendEgvpMessage(
      {
        receiver: safeId,
        xjustizMessage: { content: base64(xml) },
        attachments: [{ name: ERV_INVITATION_FILE_NAME, content: base64(pdf) }],
      },
      correlationId,
    );
    log.info(ids, "ERV reminder handed over");
    audit("pending");
    return true;
  } catch (error) {
    log.error({ ...ids, err: error }, "ERV reminder not sent");
    audit("failed");
    return false;
  }
}

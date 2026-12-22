import { randomUUID } from "node:crypto";

import type { Slot } from "../../core/domain/availability.ts";
import { courtName } from "../../core/domain/court/court.ts";
import { requireEnv } from "../infra/env.ts";
import { ervVersandClient } from "../infra/erv-versand/erv-versand-connection.ts";
import { isSafeId } from "../infra/erv-versand/erv-versand-messages.ts";
import { log } from "../infra/logging.ts";
import { surveyUrl } from "../web/paths.ts";
import { ERV_INVITATION_FILE_NAME, ervInvitationMessage } from "./erv-invitation-message.ts";
import { renderErvInvitationPdf } from "./erv-invitation-pdf.ts";

type ErvInvitation = {
  appointmentId: string;
  participantId: string;
  safeId: string;
  // The guest's name, if the judge gave one.
  name: string | null;
  aktenzeichen: string;
  // The court of the Terminanfrage, as a code of GDS.Gerichte or F-TEST: the sender of the XJustiz
  // message, and named in the PDF. Older Terminanfragen have none.
  courtCode: string | null;
  // The Rückmeldedatum, for the PDF. The XJustiz message has no field for it.
  responseDeadline: Temporal.PlainDate | null;
  slots: Slot[];
  // The guest's personal survey token.
  token: string;
  // Ties the reply of the Basisdienst to the recorded invitation.
  correlationId: string;
  now: Temporal.Instant;
};

const base64 = (content: string | Buffer) => Buffer.from(content).toString("base64");

// Hands a guest's invitation to the Basisdienst: ERV Versand, which sends it through the
// electronic legal transport (ERV) to their SAFE-ID: an XJustiz message with the invitation PDF,
// which holds the personal survey link. Returns once the broker took it over, without waiting for
// the ERV: its reply comes later with the same correlation ID (see erv-replies.ts). Returns false
// when the invitation could not be handed over, and logs why. Logs name ids only, never the
// SAFE-ID or the link.
export async function sendErvInvitation({
  appointmentId,
  participantId,
  safeId,
  name,
  aktenzeichen,
  courtCode,
  responseDeadline,
  slots,
  token,
  correlationId,
  now,
}: ErvInvitation): Promise<boolean> {
  const ids = { appointmentId, participantId, correlationId };
  // The SAFE-ID is not checked when it is entered. The Basisdienst would reject it anyway.
  if (!isSafeId(safeId)) {
    log.warn(ids, "ERV invitation not sent: not a SAFE-ID");
    return false;
  }

  try {
    const xml = ervInvitationMessage({
      aktenzeichen,
      courtCode,
      recipient: name ?? safeId,
      messageId: randomUUID(),
      documentId: randomUUID(),
      // Set in the image by CI, see Dockerfile.
      version: process.env.COMMIT_SHA || "local",
      now,
    });
    const pdf = await renderErvInvitationPdf({
      aktenzeichen,
      court: courtName(courtCode) ?? null,
      name,
      responseDeadline,
      slots,
      surveyUrl: surveyUrl(requireEnv("BASE_URL"), token),
    });

    const client = await ervVersandClient();
    // Ties the client's request logs, which know the correlation ID only, to the appointment.
    log.info(ids, "ERV invitation handing over");
    // Rejects when the broker does not confirm the request or returns it as unroutable.
    await client.sendEgvpMessage(
      {
        receiver: safeId,
        xjustizMessage: { content: base64(xml) },
        attachments: [{ name: ERV_INVITATION_FILE_NAME, content: base64(pdf) }],
      },
      correlationId,
    );
    log.info(ids, "ERV invitation handed over");
    return true;
  } catch (error) {
    log.error({ ...ids, err: error }, "ERV invitation not sent");
    return false;
  }
}

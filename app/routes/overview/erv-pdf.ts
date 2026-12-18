import type { LoaderFunctionArgs } from "react-router";

import { findInvitee } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { courtName } from "~/core/domain/court/court";
import { givenName } from "~/core/domain/participant";
import { getDb } from "~/database/database";
import { appointmentIdOf } from "~/lib/auth/appointment-guard.server";
import { renderErvInvitationPdf } from "~/lib/erv/erv-invitation-pdf";
import { requireEnv } from "~/lib/infra/env";
import { logAudit } from "~/lib/infra/logging";
import { fileName } from "~/lib/web/file-name";
import { surveyUrl } from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

export const ervPdfFileName = (aktenzeichen: string, name: string | null) =>
  fileName(["Einladung-Terminanfrage", aktenzeichen, name ?? ""], "pdf");

// The invitation of one guest of the judge's own open Terminanfrage as a PDF, to send through the
// ERV. It contains the guest's personal survey link, so it is never cached. Downloading it does not
// record an invitation: the judge does that once the PDF went out.
export async function loader({
  request,
  params,
}: Pick<LoaderFunctionArgs, "request" | "params">): Promise<Response> {
  const user = await requireRole(request, "richter");
  const id = appointmentIdOf(params);
  const invitee = await findInvitee(getDb(), user.id, id, params.participantId ?? "");
  if (!invitee) throw notFound();
  if (!invitee.safeId) throw badRequest();

  const name = givenName(invitee);
  const pdf = await renderErvInvitationPdf({
    aktenzeichen: invitee.aktenzeichen,
    court: courtName(invitee.courtCode) ?? null,
    name,
    responseDeadline: invitee.responseDeadline,
    slots: invitee.slots,
    surveyUrl: surveyUrl(requireEnv("BASE_URL"), invitee.token),
  });
  // Ids only: no SAFE-ID and no personal link.
  logAudit("participant.invitation-pdf-created", {
    actorId: user.id,
    appointmentId: id,
    participantId: invitee.id,
  });

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ervPdfFileName(invitee.aktenzeichen, name)}"`,
      "Cache-Control": "no-store",
    },
  });
}

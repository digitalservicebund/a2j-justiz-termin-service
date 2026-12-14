import type { ResponseOverview } from "../../core/domain/availability.ts";
import { courtName } from "../../core/domain/court/court.ts";
import type { FinishedReason } from "../../core/domain/notification-settings.ts";
import { appointmentUrl, newAppointmentUrl } from "../web/paths.ts";
import { deliverEmail } from "./deliver-email.ts";
import { renderSurveyFinishedEmail } from "./survey-finished-email.ts";

// Tells the judge that the Terminanfrage is finished and where it stands now. actorId is the guest
// whose answer finished it.
export function sendSurveyFinishedEmail(
  overview: ResponseOverview,
  reason: FinishedReason,
  actorId: string,
) {
  return deliverEmail({
    to: overview.judgeEmail,
    audit: { kind: "survey-finished", actorId, appointmentId: overview.appointmentId },
    link: (baseUrl) => appointmentUrl(baseUrl, overview.appointmentId),
    failure: "Failed to send survey-finished email",
    render: ({ url, from, baseUrl }) =>
      renderSurveyFinishedEmail({
        reason,
        overview,
        court: courtName(overview.courtCode) ?? null,
        terminUrl: url,
        newTerminUrl: newAppointmentUrl(baseUrl),
        organizerEmail: from,
      }),
  });
}

import type { ResponseOverview } from "../../core/domain/availability.ts";
import { courtName } from "../../core/domain/court/court.ts";
import type { FinishedReason } from "../../core/domain/notification-settings.ts";
import { appointmentUrl, newAppointmentUrl } from "../web/paths.ts";
import { deliverEmail } from "./deliver-email.ts";
import { renderSurveyFinishedEmail } from "./survey-finished-email.ts";

// Tells the judge that the Terminanfrage is finished and where it stands now.
export function sendSurveyFinishedEmail(overview: ResponseOverview, reason: FinishedReason) {
  return deliverEmail({
    to: overview.judgeEmail,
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

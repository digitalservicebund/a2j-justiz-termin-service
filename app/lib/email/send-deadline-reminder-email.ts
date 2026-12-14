import { SYSTEM_ACTOR } from "../infra/logging.ts";
import { surveyUrl } from "../web/paths.ts";
import {
  renderDeadlineReminderEmail,
  type DeadlineReminderEmail,
} from "./deadline-reminder-email.ts";
import { deliverEmail } from "./deliver-email.ts";

type Reminder = Omit<DeadlineReminderEmail, "surveyUrl"> & {
  to: string;
  token: string;
  appointmentId: string;
  participantId: string;
};

// Reminds a guest by e-mail, on the day of the Rückmeldedatum, with their personal survey link. The
// daily job sends it, so the system is the actor. Returns whether the mail went out.
export function sendDeadlineReminderEmail({
  to,
  token,
  appointmentId,
  participantId,
  ...termin
}: Reminder) {
  return deliverEmail({
    to,
    audit: { kind: "deadline-reminder", actorId: SYSTEM_ACTOR, appointmentId, participantId },
    link: (baseUrl) => surveyUrl(baseUrl, token),
    failure: "Failed to send deadline-reminder email",
    render: ({ url }) => renderDeadlineReminderEmail({ ...termin, surveyUrl: url }),
  });
}

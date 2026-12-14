import { courtName } from "../../core/domain/court/court.ts";
import { appointmentUrl, surveyUrl } from "../web/paths.ts";
import { renderDeadlineReachedEmail, renderDeadlineReminderEmail } from "./deadline-emails.ts";
import { deliverEmail } from "./deliver-email.ts";

type Termin = { aktenzeichen: string; courtCode: string | null; responseDeadline: string };

const terminOf = ({ aktenzeichen, courtCode, responseDeadline }: Termin) => ({
  aktenzeichen,
  court: courtName(courtCode) ?? null,
  responseDeadline,
});

// Reminds a guest on the deadline day, with their personal link. Returns whether the mail went out.
export function sendDeadlineReminderEmail(termin: Termin, guest: { email: string; token: string }) {
  return deliverEmail({
    to: guest.email,
    link: (baseUrl) => surveyUrl(baseUrl, guest.token),
    failure: "Failed to send deadline reminder email",
    render: ({ url }) => renderDeadlineReminderEmail({ ...terminOf(termin), surveyUrl: url }),
  });
}

// Tells the judge on the day after the deadline that guests have not answered.
export function sendDeadlineReachedEmail(
  termin: Termin & { appointmentId: string; judgeEmail: string },
) {
  return deliverEmail({
    to: termin.judgeEmail,
    link: (baseUrl) => appointmentUrl(baseUrl, termin.appointmentId),
    failure: "Failed to send deadline-reached email",
    render: ({ url }) => renderDeadlineReachedEmail({ ...terminOf(termin), terminUrl: url }),
  });
}

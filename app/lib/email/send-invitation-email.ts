import { surveyUrl } from "../web/paths.ts";
import { deliverEmail } from "./deliver-email.ts";
import { renderInvitationEmail, type InvitationEmail } from "./invitation-email.ts";

type Invitation = Omit<InvitationEmail, "surveyUrl"> & {
  to: string;
  token: string;
  // The judge who sends it, the Terminanfrage and the guest, for the audit log.
  actorId: string;
  appointmentId: string;
  participantId: string;
  // Names the mail, so that a bounce finds the invitation (see deliver-email.ts).
  messageId: string;
};

// Mails a guest the personal link to the survey. Returns whether the mail went out.
export function sendInvitationEmail({
  to,
  messageId,
  token,
  actorId,
  appointmentId,
  participantId,
  ...termin
}: Invitation) {
  return deliverEmail({
    to,
    messageId,
    audit: { kind: "invitation", actorId, appointmentId, participantId },
    link: (baseUrl) => surveyUrl(baseUrl, token),
    failure: "Failed to send invitation email",
    render: ({ url }) => renderInvitationEmail({ ...termin, surveyUrl: url }),
  });
}

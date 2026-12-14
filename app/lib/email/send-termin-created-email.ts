import { appointmentUrl } from "../web/paths.ts";
import { deliverEmail } from "./deliver-email.ts";
import { renderTerminCreatedEmail, type TerminCreatedEmail } from "./termin-created-email.ts";

type Notification = Omit<TerminCreatedEmail, "terminUrl" | "organizerEmail"> & {
  to: string;
  appointmentId: string;
  // The judge who published it, for the audit log.
  actorId: string;
};

// Tells the judge that the Terminanfrage is open and attaches the tentative time slots.
export function sendTerminCreatedEmail({ to, appointmentId, actorId, ...termin }: Notification) {
  return deliverEmail({
    to,
    audit: { kind: "termin-created", actorId, appointmentId },
    link: (baseUrl) => appointmentUrl(baseUrl, appointmentId),
    failure: "Failed to send Terminanfrage-created email",
    render: ({ url, from }) =>
      renderTerminCreatedEmail({ ...termin, terminUrl: url, organizerEmail: from }),
  });
}

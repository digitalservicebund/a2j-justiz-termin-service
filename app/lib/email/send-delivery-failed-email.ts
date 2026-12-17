import { SYSTEM_ACTOR } from "../infra/logging.ts";
import { appointmentUrl } from "../web/paths.ts";
import { deliverEmail } from "./deliver-email.ts";
import { renderDeliveryFailedEmail, type DeliveryFailedEmail } from "./delivery-failed-email.ts";

type Notice = Omit<DeliveryFailedEmail, "terminUrl"> & { to: string; appointmentId: string };

// Tells the judge which invitations and reminders did not reach the guests, with a link to the
// Terminanfrage. The daily job sends it, so the system is the actor. Returns whether the mail went
// out.
export function sendDeliveryFailedEmail({ to, appointmentId, ...termin }: Notice) {
  return deliverEmail({
    to,
    audit: { kind: "delivery-failed", actorId: SYSTEM_ACTOR, appointmentId },
    link: (baseUrl) => appointmentUrl(baseUrl, appointmentId),
    failure: "Failed to send delivery-failed email",
    render: ({ url }) => renderDeliveryFailedEmail({ ...termin, terminUrl: url }),
  });
}

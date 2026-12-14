import { SYSTEM_ACTOR } from "../infra/logging.ts";
import { selectUrl } from "../web/paths.ts";
import { renderDeadlineReachedEmail, type DeadlineReachedEmail } from "./deadline-reached-email.ts";
import { deliverEmail } from "./deliver-email.ts";

type Notice = Omit<DeadlineReachedEmail, "selectUrl"> & { to: string; appointmentId: string };

// Tells the judge, from the day after the Rückmeldedatum, that it is over, with a link to review
// the windows. The daily job sends it, so the system is the actor. Returns whether the mail went
// out.
export function sendDeadlineReachedEmail({ to, appointmentId, ...termin }: Notice) {
  return deliverEmail({
    to,
    audit: { kind: "deadline-reached", actorId: SYSTEM_ACTOR, appointmentId },
    link: (baseUrl) => selectUrl(baseUrl, appointmentId),
    failure: "Failed to send deadline-reached email",
    render: ({ url }) => renderDeadlineReachedEmail({ ...termin, selectUrl: url }),
  });
}

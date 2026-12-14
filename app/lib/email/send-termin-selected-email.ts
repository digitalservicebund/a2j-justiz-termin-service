import { log } from "../infra/logging.ts";
import { auditEmail, sendEmail } from "./deliver-email.ts";
import { renderTerminSelectedEmail, type TerminSelectedEmail } from "./termin-selected-email.ts";

type Notification = TerminSelectedEmail & {
  to: string;
  // The judge who chose the Termin, for the audit log.
  actorId: string;
};

// Tells a guest which Termin the judge chose. The mail has no link into the app, so it needs no
// BASE_URL. A mail problem never undoes the confirmation: failures are logged with ids only, not
// thrown. Records the mail in the audit log. Returns whether the mail went out.
export async function sendTerminSelectedEmail({
  to,
  actorId,
  ...termin
}: Notification): Promise<boolean> {
  const audit = {
    kind: "termin-selected",
    actorId,
    appointmentId: termin.appointmentId,
    participantId: termin.participantId,
  } as const;
  try {
    await sendEmail({ to, render: () => renderTerminSelectedEmail(termin) });
    auditEmail(audit, true);
    return true;
  } catch (error) {
    auditEmail(audit, false);
    log.error(
      {
        err: error,
        appointmentId: termin.appointmentId,
        participantId: termin.participantId,
      },
      "Failed to send Termin-selected email",
    );
    return false;
  }
}

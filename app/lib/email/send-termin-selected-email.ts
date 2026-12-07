import { log } from "../infra/logging.ts";
import { sendEmail } from "./deliver-email.ts";
import { renderTerminSelectedEmail, type TerminSelectedEmail } from "./termin-selected-email.ts";

type Notification = TerminSelectedEmail & { to: string };

// Tells a guest which Termin the judge chose. The mail has no link into the app, so it needs no
// BASE_URL. A mail problem never undoes the confirmation: failures are logged with ids only, not
// thrown. Returns whether the mail went out.
export async function sendTerminSelectedEmail({ to, ...termin }: Notification): Promise<boolean> {
  try {
    await sendEmail({ to, render: () => renderTerminSelectedEmail(termin) });
    return true;
  } catch (error) {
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

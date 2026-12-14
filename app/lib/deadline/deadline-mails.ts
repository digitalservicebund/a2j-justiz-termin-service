import {
  claimDueDeadlineNotices,
  claimDueReminders,
} from "../../adapters/appointments/deadline.server.ts";
import { deadlineMailDays } from "../../core/domain/time/response-deadline.ts";
import { getDb } from "../../database/database.ts";
import {
  sendDeadlineReachedEmail,
  sendDeadlineReminderEmail,
} from "../email/send-deadline-emails.ts";
import { log } from "../infra/logging.ts";

// How often the server looks for mails about the Rückmeldedatum that are due.
const INTERVAL_MS = 15 * 60 * 1000;

// Sends the mails about the Rückmeldedatum that are due at `now`: the reminder to the guests who
// have not answered on the deadline day, and the note to the judge on the day after it. Each
// Terminanfrage is claimed before its mails go out, so a run on another server, or the next run,
// never sends them again (see deadline.server.ts). Never throws.
export async function sendDueDeadlineMails(now: Date): Promise<void> {
  const days = deadlineMailDays(now);
  if (!days) return;
  try {
    const db = getDb();
    for (const reminder of await claimDueReminders(db, days.remind)) {
      const results = await Promise.all(
        reminder.guests.map((guest) => sendDeadlineReminderEmail(reminder, guest)),
      );
      log.info(
        {
          appointmentId: reminder.appointmentId,
          sent: results.filter(Boolean).length,
          failed: results.filter((sent) => !sent).length,
        },
        "deadline reminders sent",
      );
    }
    for (const notice of await claimDueDeadlineNotices(db, days.notify)) {
      const sent = await sendDeadlineReachedEmail(notice);
      log.info({ appointmentId: notice.appointmentId, sent }, "deadline-reached email sent");
    }
  } catch (error) {
    log.error({ err: error }, "deadline mails failed");
  }
}

let timer: ReturnType<typeof setInterval> | undefined;

// Looks for due mails now and then every INTERVAL_MS, until stopDeadlineMails.
export function startDeadlineMails(): void {
  if (timer) return;
  void sendDueDeadlineMails(new Date());
  timer = setInterval(() => void sendDueDeadlineMails(new Date()), INTERVAL_MS);
  // The timer alone does not keep the process running.
  timer.unref();
}

export function stopDeadlineMails(): void {
  clearInterval(timer);
  timer = undefined;
}

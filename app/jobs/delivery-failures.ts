import {
  claimFailures,
  listUnhandledFailures,
  readFailureReport,
  releaseFailures,
} from "../adapters/appointments/delivery-failures.server.ts";
import { courtName } from "../core/domain/court/court.ts";
import { deliveryFailures } from "../core/domain/delivery-failure.ts";
import { ERV_REPLY_TIMEOUT_MS } from "../core/domain/invitation.ts";
import { sendDeliveryFailedEmail } from "../lib/email/send-delivery-failed-email.ts";
import { log } from "../lib/infra/logging.ts";
import type { DailyTask } from "./daily.ts";

// Tells the judge about invitations and reminders that did not reach a guest and that nobody showed
// them yet (see delivery-failure.ts): e-mails that bounced, which the task email-bounces just
// marked, ERV messages the ERV refused or did not answer in time, and reminders that failed. One
// mail per Terminanfrage lists them all.
//
// It runs last, after the reminders. An ERV reminder from the same run has no reply yet, so its
// failure is told the next day.
//
// Each Terminanfrage's failures are claimed before the mail goes out, so nothing is told twice. If
// the mail does not go out, the claim is given back and the next run tries again.
export const deliveryFailuresTask: DailyTask = {
  name: "delivery-failures",
  async run({ db, now }) {
    let failures = 0;
    let told = 0;
    const pendingBefore = now.subtract({ milliseconds: ERV_REPLY_TIMEOUT_MS });
    for (const appointmentId of await listUnhandledFailures(db, pendingBefore)) {
      try {
        const report = await readFailureReport(db, appointmentId);
        if (!report) continue;
        const { tell, handled } = deliveryFailures(report.guests, report.status === "open", now);
        const claimed = await claimFailures(db, handled);
        const isClaimed = ({ kind, id }: { kind: string; id: string }) =>
          claimed.some((message) => message.kind === kind && message.id === id);
        const undelivered = tell
          .filter(({ message }) => isClaimed(message))
          .map(({ guestId, guest, kind, channel }) => ({ guestId, guest, kind, channel }));
        if (undelivered.length === 0) continue;
        const sent = await sendDeliveryFailedEmail({
          to: report.judgeEmail,
          appointmentId,
          aktenzeichen: report.aktenzeichen,
          court: courtName(report.courtCode) ?? null,
          undelivered,
        });
        if (sent) {
          told += undelivered.length;
        } else {
          failures += 1;
          await releaseFailures(db, claimed);
        }
      } catch (error) {
        failures += 1;
        log.error({ err: error, appointmentId }, "Delivery failures not handled");
      }
    }
    log.info({ told, failed: failures }, "Delivery failures handled");
    return { failures };
  },
};

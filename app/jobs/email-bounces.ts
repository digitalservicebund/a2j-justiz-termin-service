import { markEmailBounced } from "../adapters/appointments/bounces.server.ts";
import { readBounceReport } from "../lib/email/bounce-report.ts";
import { createImapClient } from "../lib/infra/imap.ts";
import { log, logAudit, SYSTEM_ACTOR } from "../lib/infra/logging.ts";
import type { DailyTask } from "./daily.ts";

// Bounces of the e-mail invitations and reminders. A mail server that accepted a mail can still
// fail to deliver it later, and then sends a bounce (a delivery status notification) to the
// mailbox the app sends from. This task reads that mailbox once a day, before the reminders go out:
//
// - A permanent failure marks the invitation or reminder whose Message-ID it quotes as failed
//   ("bounced"), as the ERV does when it could not deliver. The person page then shows it, and the
//   guest gets no more mails through that invitation (see emailOfInvitedGuest, reminderChannels).
// - Every permanent bounce is deleted once it is handled, also one that belongs to no invitation or
//   reminder, such as a bounced sign-in link. Temporary failures and all other mail stay.
//
// Only ids are logged, never addresses or what the bounce says. A bounce that matches no invitation
// or reminder is logged with why: the Message-ID it quotes (compare it with "E-mail sent" in the
// log), or the content types of its parts when it quotes none.
export const emailBouncesTask: DailyTask = {
  name: "email-bounces",
  async run({ db }) {
    const client = createImapClient();
    await client.connect();
    let failures = 0;
    let bounced = 0;
    let unmatched = 0;
    try {
      const lock = await client.getMailboxLock("INBOX");
      try {
        // A server-side preselection by the content type of delivery status notifications; the
        // report itself decides (see readBounceReport).
        const uids =
          (await client.search({ header: { "content-type": "delivery-status" } }, { uid: true })) ||
          [];
        for (const uid of uids) {
          try {
            const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
            if (!message || !message.source) continue;
            const report = readBounceReport(message.source.toString());
            if (report.kind !== "permanent") continue;
            const email = report.messageId
              ? await markEmailBounced(db, report.messageId)
              : undefined;
            if (email) {
              bounced += 1;
              logAudit("email.bounced", {
                actorId: SYSTEM_ACTOR,
                appointmentId: email.appointmentId,
                participantId: email.participantId,
                [email.kind === "invitation" ? "invitationId" : "reminderId"]: email.id,
              });
            } else {
              unmatched += 1;
              log.warn(
                report.originalMessageId
                  ? { reason: "no-sent-email", messageId: report.originalMessageId }
                  : { reason: "no-message-id", partTypes: report.partTypes },
                "E-mail bounce matches no invitation or reminder",
              );
            }
            // Only once it is recorded: a bounce that could not be handled stays for the next run.
            await client.messageDelete(String(uid), { uid: true });
          } catch (error) {
            failures += 1;
            log.error({ err: error }, "E-mail bounce not handled");
          }
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => client.close());
    }
    log.info({ bounced, unmatched, failed: failures }, "E-mail bounces handled");
    return { failures };
  },
};

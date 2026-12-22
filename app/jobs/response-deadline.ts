import { randomUUID } from "node:crypto";

import {
  claimDeadlineNotice,
  claimReminders,
  listDeadlineNoticesDue,
  listGuestsToRemind,
  listRemindersDue,
  recordReminder,
  settleErvReminder,
  type ClaimedAppointment,
  type ReminderGuest,
} from "../adapters/appointments/response-deadline.server.ts";
import { courtName } from "../core/domain/court/court.ts";
import {
  judgeGetsDeadlineNotice,
  reminderChannels,
  type ReminderChannel,
} from "../core/domain/deadline-reminder.ts";
import { berlinDay } from "../core/domain/time/time-zone.ts";
import { sendDeadlineReachedEmail } from "../lib/email/send-deadline-reached-email.ts";
import { sendDeadlineReminderEmail } from "../lib/email/send-deadline-reminder-email.ts";
import { sendErvReminder } from "../lib/erv/send-erv-reminder.ts";
import { log } from "../lib/infra/logging.ts";
import type { DailyContext, DailyTask } from "./daily.ts";

// The Rückmeldedatum of the open Terminanfragen (issue #231):
//
// 1. On the deadline day, remind every guest who has not answered on each channel their invitation
//    reached them (see reminderChannels).
// 2. From the day after, tell the judge that the deadline is over (see judgeGetsDeadlineNotice).
//
// Each Terminanfrage is claimed before anything is sent (see response-deadline.server.ts), so
// nothing goes out twice. A message that fails is logged, recorded and not tried again.
export const responseDeadlineTask: DailyTask = {
  name: "response-deadline",
  async run(context) {
    const today = berlinDay(context.now);
    const reminders = await sendReminders(context, today);
    const notices = await sendDeadlineNotices(context, today);
    return { failures: reminders + notices };
  },
};

// Returns how many reminders failed.
async function sendReminders(context: DailyContext, today: Temporal.PlainDate): Promise<number> {
  let failures = 0;
  for (const appointmentId of await listRemindersDue(context.db, today)) {
    try {
      const appointment = await claimReminders(context.db, appointmentId, today);
      if (!appointment) continue;
      const guests = await listGuestsToRemind(context.db, appointmentId);
      let sent = 0;
      let failed = 0;
      for (const guest of guests) {
        for (const channel of reminderChannels(guest, appointment.responseDeadline)) {
          if (await remind(context, appointment, guest, channel)) sent += 1;
          else failed += 1;
        }
      }
      failures += failed;
      log.info({ appointmentId, sent, failed }, "Deadline reminders handled");
    } catch (error) {
      failures += 1;
      log.error({ err: error, appointmentId }, "Deadline reminders failed");
    }
  }
  return failures;
}

// Reminds one guest on one channel and records it. Returns whether it went out (an ERV reminder:
// was handed over).
async function remind(
  { db, now, ervClient }: DailyContext,
  appointment: ClaimedAppointment,
  guest: ReminderGuest,
  channel: ReminderChannel,
): Promise<boolean> {
  const court = courtName(appointment.courtCode) ?? null;
  const ids = { appointmentId: appointment.id, participantId: guest.id };

  if (channel === "email") {
    const messageId = randomUUID();
    const sent = await sendDeadlineReminderEmail({
      to: guest.email ?? "",
      messageId,
      token: guest.token,
      aktenzeichen: appointment.aktenzeichen,
      court,
      responseDeadline: appointment.responseDeadline,
      ...ids,
    });
    await recordReminder(db, guest.id, { channel, sent, messageId });
    return sent;
  }

  // Recorded before it is handed over, so a fast reply finds it.
  const correlationId = randomUUID();
  await recordReminder(db, guest.id, { channel, correlationId });
  let handedOver = false;
  try {
    handedOver = await sendErvReminder(await ervClient(), {
      ...ids,
      safeId: guest.safeId ?? "",
      name: guest.name,
      aktenzeichen: appointment.aktenzeichen,
      courtCode: appointment.courtCode,
      responseDeadline: appointment.responseDeadline,
      token: guest.token,
      correlationId,
      now,
    });
  } catch (error) {
    // The Basisdienst could not be reached.
    log.error({ err: error, ...ids, correlationId }, "ERV reminder not sent");
  }
  if (!handedOver) {
    await settleErvReminder(db, correlationId, { status: "failed", failure: "not handed over" });
  }
  return handedOver;
}

// Returns how many notices failed.
async function sendDeadlineNotices(
  { db }: DailyContext,
  today: Temporal.PlainDate,
): Promise<number> {
  let failures = 0;
  for (const appointmentId of await listDeadlineNoticesDue(db, today)) {
    try {
      const notice = await claimDeadlineNotice(db, appointmentId, today);
      if (!notice) continue;
      if (!judgeGetsDeadlineNotice(notice)) {
        log.info(
          {
            appointmentId,
            notifyOnDeadlineReached: notice.notifyOnDeadlineReached,
            waitingFor: notice.waitingFor,
          },
          "Deadline notice not mailed",
        );
        continue;
      }
      const sent = await sendDeadlineReachedEmail({
        to: notice.judgeEmail,
        appointmentId,
        aktenzeichen: notice.aktenzeichen,
        court: courtName(notice.courtCode) ?? null,
        responseDeadline: notice.responseDeadline,
      });
      if (!sent) failures += 1;
    } catch (error) {
      failures += 1;
      log.error({ err: error, appointmentId }, "Deadline notice failed");
    }
  }
  return failures;
}

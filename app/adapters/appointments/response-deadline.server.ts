import { sql, type Kysely } from "kysely";

import type { GuestToRemind } from "../../core/domain/deadline-reminder.ts";
import type { ErvSettlement, InvitationStatus } from "../../core/domain/invitation.ts";
import { notificationSettings } from "../../core/domain/notification-settings.ts";
import { dayFromSql, dayToSql, instantFromSql } from "../../core/domain/time/sql.ts";
import type { Database } from "../../database/types.ts";

// What the daily job reads and claims around the Rückmeldedatum. Each step claims its Terminanfrage
// with a conditional update before it sends anything, so several runs at once, or a run that is
// started again, send every reminder and every notice at most once. The update also checks that the
// Terminanfrage is still open, right before sending.
//
// `today` is the Berlin day of the run.

// A Terminanfrage the job claimed, with what its messages say about it.
export type ClaimedAppointment = {
  id: string;
  userId: string;
  aktenzeichen: string;
  // The code of the court in GDS.Gerichte. Older Terminanfragen have none.
  courtCode: string | null;
  responseDeadline: Temporal.PlainDate;
};

// A guest of a claimed Terminanfrage, with what reminding them needs.
export type ReminderGuest = GuestToRemind & {
  id: string;
  name: string | null;
  token: string;
};

// The open Terminanfragen whose guests are to be reminded today: the deadline is today and their
// reminders were not sent yet.
export async function listRemindersDue(
  db: Kysely<Database>,
  today: Temporal.PlainDate,
): Promise<string[]> {
  const rows = await db
    .selectFrom("appointment")
    .select("id")
    .where("status", "=", "open")
    .where("response_deadline", "=", dayToSql(today))
    .where("reminder_sent_at", "is", null)
    .orderBy("id")
    .execute();
  return rows.map(({ id }) => id);
}

// Claims the reminders of a Terminanfrage for this run. Undefined when another run claimed them,
// the Terminanfrage is no longer open, or the deadline is not today.
export async function claimReminders(
  db: Kysely<Database>,
  appointmentId: string,
  today: Temporal.PlainDate,
): Promise<ClaimedAppointment | undefined> {
  const row = await db
    .updateTable("appointment")
    .set({ reminder_sent_at: sql`NOW()` })
    .where("id", "=", appointmentId)
    .where("status", "=", "open")
    .where("response_deadline", "=", dayToSql(today))
    .where("reminder_sent_at", "is", null)
    .returning(["id", "user_id", "aktenzeichen", "court_code", "response_deadline"])
    .executeTakeFirst();
  return row ? claimed(row) : undefined;
}

// The guests the judge listed, with a personal link, whether they answered and their invitations,
// in the order they were added. Guests of the universal link answered by coming, so they are not
// among them.
export async function listGuestsToRemind(
  db: Kysely<Database>,
  appointmentId: string,
): Promise<ReminderGuest[]> {
  const guests = await db
    .selectFrom("participant")
    .select((eb) => [
      "participant.id",
      "participant.name",
      "participant.email",
      "participant.safe_id as safeId",
      "participant.token",
      eb
        .exists(
          eb
            .selectFrom("participant_response")
            .select(sql`1`.as("one"))
            .whereRef("participant_response.participant_id", "=", "participant.id"),
        )
        .as("answered"),
    ])
    .where("participant.appointment_id", "=", appointmentId)
    .where("participant.type", "=", "individual")
    .where("participant.token", "is not", null)
    .orderBy("participant.created_at")
    .orderBy("participant.id")
    .execute();
  if (guests.length === 0) return [];

  const invitations = await db
    .selectFrom("participant_invitation")
    .select(["participant_id", "channel", "status", "created_at"])
    .where(
      "participant_id",
      "in",
      guests.map(({ id }) => id),
    )
    .execute();

  return guests.flatMap(({ token, ...guest }) =>
    token
      ? [
          {
            ...guest,
            token,
            answered: Boolean(guest.answered),
            invitations: invitations
              .filter(({ participant_id }) => participant_id === guest.id)
              .map(({ channel, status, created_at }) => ({
                channel,
                status,
                at: instantFromSql(created_at),
              })),
          },
        ]
      : [],
  );
}

// Records a reminder: an e-mail once it went out or failed, with the id of its Message-ID, which a
// later bounce quotes (see markEmailBounced); an ERV reminder as pending until the reply with its
// correlation ID settles it (see settleErvReminder).
export async function recordReminder(
  db: Kysely<Database>,
  participantId: string,
  reminder:
    | { channel: "email"; sent: boolean; messageId: string }
    | { channel: "erv"; correlationId: string },
): Promise<void> {
  const status: InvitationStatus =
    reminder.channel === "erv" ? "pending" : reminder.sent ? "sent" : "failed";
  await db
    .insertInto("participant_reminder")
    .values({
      participant_id: participantId,
      channel: reminder.channel,
      status,
      correlation_id: reminder.channel === "erv" ? reminder.correlationId : reminder.messageId,
      failure: status === "failed" ? "not sent" : null,
    })
    .execute();
}

// Settles the pending ERV reminder with this correlation ID with the reply of the Basisdienst.
// Returns false when there is none, for example because the reply belongs to an invitation.
export async function settleErvReminder(
  db: Kysely<Database>,
  correlationId: string,
  settlement: ErvSettlement,
): Promise<boolean> {
  const settled = await db
    .updateTable("participant_reminder")
    .set({
      status: settlement.status,
      failure: settlement.status === "failed" ? settlement.failure : null,
    })
    .where("correlation_id", "=", correlationId)
    .where("channel", "=", "erv")
    .where("status", "=", "pending")
    .returning("id")
    .executeTakeFirst();
  return Boolean(settled);
}

// The open Terminanfragen whose deadline is over (it was before today) and whose judge was not
// told yet. A notice the job missed is still due later.
export async function listDeadlineNoticesDue(
  db: Kysely<Database>,
  today: Temporal.PlainDate,
): Promise<string[]> {
  const rows = await db
    .selectFrom("appointment")
    .select("id")
    .where("status", "=", "open")
    .where("response_deadline", "<", dayToSql(today))
    .where("deadline_notified_at", "is", null)
    .orderBy("id")
    .execute();
  return rows.map(({ id }) => id);
}

// A claimed deadline notice: the Terminanfrage, where the judge is reached, and what decides
// whether they get it.
export type ClaimedDeadlineNotice = ClaimedAppointment & {
  judgeEmail: string;
  notifyOnDeadlineReached: boolean;
  // How many guests the judge listed have not answered, at the time of the claim.
  waitingFor: number;
};

// Claims the deadline notice of a Terminanfrage for this run. The claim stands whether the e-mail
// goes out or not, so switching the setting on later, or a guest added later, sends no old notice
// (like finished_notified_at). Undefined when another run claimed it or the Terminanfrage is no longer
// open.
export async function claimDeadlineNotice(
  db: Kysely<Database>,
  appointmentId: string,
  today: Temporal.PlainDate,
): Promise<ClaimedDeadlineNotice | undefined> {
  return db.transaction().execute(async (trx) => {
    const row = await trx
      .updateTable("appointment")
      .set({ deadline_notified_at: sql`NOW()` })
      .where("id", "=", appointmentId)
      .where("status", "=", "open")
      .where("response_deadline", "<", dayToSql(today))
      .where("deadline_notified_at", "is", null)
      .returning(["id", "user_id", "aktenzeichen", "court_code", "response_deadline"])
      .executeTakeFirst();
    if (!row) return undefined;

    // Counted now, not taken from finished_notified_at: that is only set when an answer finishes
    // the Terminanfrage, so it misses a guest the judge removed or added after the last answer.
    // Guests of the universal link answered by coming, so only the listed guests count, as in
    // countInvited() of survey.server.ts.
    const { waiting_for } = await trx
      .selectFrom("participant")
      .select((eb) => eb.fn.countAll<string>().as("waiting_for"))
      .where("participant.appointment_id", "=", row.id)
      .where("participant.type", "=", "individual")
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom("participant_response")
              .select("participant_response.id")
              .whereRef("participant_response.participant_id", "=", "participant.id"),
          ),
        ),
      )
      .executeTakeFirstOrThrow();

    const judge = await trx
      .selectFrom("user")
      .leftJoin("richter", "richter.user_id", "user.id")
      .select([
        "user.email",
        "richter.notify_on_finished",
        "richter.notify_on_each_answer",
        "richter.notify_on_deadline_reached",
      ])
      .where("user.id", "=", row.user_id)
      .executeTakeFirstOrThrow();
    const { notify_on_finished, notify_on_each_answer, notify_on_deadline_reached } = judge;
    // Without a richter row the left join leaves the columns empty: the defaults apply.
    const settings = notificationSettings(
      notify_on_finished === null ||
        notify_on_each_answer === null ||
        notify_on_deadline_reached === null
        ? undefined
        : { notify_on_finished, notify_on_each_answer, notify_on_deadline_reached },
    );
    return {
      ...claimed(row),
      judgeEmail: judge.email,
      notifyOnDeadlineReached: settings.onDeadlineReached,
      waitingFor: Number(waiting_for),
    };
  });
}

function claimed(row: {
  id: string;
  user_id: string;
  aktenzeichen: string;
  court_code: string | null;
  response_deadline: string | null;
}): ClaimedAppointment {
  // The claim only matches rows with a deadline.
  if (row.response_deadline === null) throw new Error("A claimed Terminanfrage has no deadline");
  return {
    id: row.id,
    userId: row.user_id,
    aktenzeichen: row.aktenzeichen,
    courtCode: row.court_code,
    responseDeadline: dayFromSql(row.response_deadline),
  };
}

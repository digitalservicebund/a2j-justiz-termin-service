import type { ExpressionBuilder, Kysely } from "kysely";

import type { Database } from "../../database/types.ts";

type Executor = Kysely<Database>;

type DueTermin = {
  appointmentId: string;
  aktenzeichen: string;
  courtCode: string | null;
  responseDeadline: string;
};

export type DueReminder = DueTermin & {
  // The guests to remind: invited with a personal link and an e-mail address, no answer yet.
  guests: Array<{ participantId: string; email: string; token: string }>;
};

export type DueDeadlineNotice = DueTermin & { judgeEmail: string };

// Whether a guest with a personal link of the appointment has not answered yet. A guest has
// answered once there is a response of theirs.
const someoneWaiting = (eb: ExpressionBuilder<Database, "appointment">) =>
  eb.exists(
    eb
      .selectFrom("participant")
      .select("participant.id")
      .whereRef("participant.appointment_id", "=", "appointment.id")
      .where("participant.type", "=", "individual")
      .where((inner) =>
        inner.not(
          inner.exists(
            inner
              .selectFrom("participant_response")
              .select("participant_response.id")
              .whereRef("participant_response.participant_id", "=", "participant.id"),
          ),
        ),
      ),
  );

// Claims the open Terminanfragen whose Rückmeldedatum is `day` and whose guests were not reminded
// yet, and returns them with the guests to remind. Claiming sets reminder_sent_at in the same
// statement, so that several servers never remind twice; a mail that fails is not sent again.
export async function claimDueReminders(db: Executor, day: string): Promise<DueReminder[]> {
  const claimed = await db
    .updateTable("appointment")
    .set({ reminder_sent_at: new Date() })
    .where("status", "=", "open")
    .where("response_deadline", "=", day)
    .where("reminder_sent_at", "is", null)
    .where(someoneWaiting)
    .returning(["id", "aktenzeichen", "court_code"])
    .execute();
  if (claimed.length === 0) return [];

  const guests = await db
    .selectFrom("participant")
    .select(["id", "appointment_id", "email", "token"])
    .where(
      "appointment_id",
      "in",
      claimed.map(({ id }) => id),
    )
    .where("type", "=", "individual")
    .where("email", "is not", null)
    .where("token", "is not", null)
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
    .execute();

  return claimed.map((appointment) => ({
    appointmentId: appointment.id,
    aktenzeichen: appointment.aktenzeichen,
    courtCode: appointment.court_code,
    responseDeadline: day,
    guests: guests
      .filter((guest) => guest.appointment_id === appointment.id)
      .map((guest) => ({
        participantId: guest.id,
        email: guest.email as string,
        token: guest.token as string,
      })),
  }));
}

// Claims the open Terminanfragen whose Rückmeldedatum was `day`, while guests have still not
// answered and the judge wants to hear about it, and returns them with the judge's address.
// Claiming sets deadline_notified_at in the same statement, as claimDueReminders does. A judge
// without a richter row has the default setting, which is on.
export async function claimDueDeadlineNotices(
  db: Executor,
  day: string,
): Promise<DueDeadlineNotice[]> {
  const claimed = await db
    .updateTable("appointment")
    .set({ deadline_notified_at: new Date() })
    .where("status", "=", "open")
    .where("response_deadline", "=", day)
    .where("deadline_notified_at", "is", null)
    .where(someoneWaiting)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom("richter")
            .select("richter.user_id")
            .whereRef("richter.user_id", "=", "appointment.user_id")
            .where("richter.notify_on_deadline_reached", "=", false),
        ),
      ),
    )
    .returning(["id", "user_id", "aktenzeichen", "court_code"])
    .execute();
  if (claimed.length === 0) return [];

  const judges = await db
    .selectFrom("user")
    .select(["id", "email"])
    .where(
      "id",
      "in",
      claimed.map(({ user_id }) => user_id),
    )
    .execute();
  const emailOf = new Map(judges.map(({ id, email }) => [id, email]));

  return claimed.flatMap((appointment) => {
    const judgeEmail = emailOf.get(appointment.user_id);
    if (!judgeEmail) return [];
    return [
      {
        appointmentId: appointment.id,
        aktenzeichen: appointment.aktenzeichen,
        courtCode: appointment.court_code,
        responseDeadline: day,
        judgeEmail,
      },
    ];
  });
}

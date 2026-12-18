import type { Kysely } from "kysely";

import { compareAbsences } from "../../core/domain/absence.ts";
import { courtName } from "../../core/domain/court/court.ts";
import type {
  SummaryGuest,
  SummaryMessage,
  TerminanfrageSummary,
} from "../../core/domain/terminanfrage-summary.ts";
import { dayFromSql, instantFromSql } from "../../core/domain/time/sql.ts";
import { confirmedWindow } from "../../core/domain/time/time-range.ts";
import type { Database } from "../../database/types.ts";
import { readAvailability } from "./availability.server.ts";

// Everything the Zusammenfassung of the user's own published Terminanfrage shows. Undefined for a
// draft, an unknown Terminanfrage and one of another user alike.
export async function readTerminanfrageSummary(
  db: Kysely<Database>,
  userId: string,
  appointmentId: string,
): Promise<TerminanfrageSummary | undefined> {
  const appointment = await db
    .selectFrom("appointment")
    .innerJoin("user", "user.id", "appointment.user_id")
    .select([
      "appointment.aktenzeichen",
      "appointment.status",
      "appointment.court_code",
      "appointment.response_deadline",
      "appointment.min_duration_minutes",
      "appointment.confirmed_start_time",
      "appointment.confirmed_end_time",
      "appointment.created_at",
      "user.name as judge",
    ])
    .where("appointment.id", "=", appointmentId)
    .where("appointment.user_id", "=", userId)
    .where("appointment.status", "!=", "draft")
    .executeTakeFirst();
  if (!appointment || appointment.status === "draft") return undefined;

  const participants = await db
    .selectFrom("participant")
    .select(["id", "name", "email", "safe_id", "type", "created_at"])
    .where("appointment_id", "=", appointmentId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  const ids = participants.map(({ id }) => id);

  const [availability, invitations, reminders, answers, absences] = await Promise.all([
    readAvailability(db, appointmentId),
    ids.length === 0
      ? []
      : db
          .selectFrom("participant_invitation")
          .select(["participant_id", "channel", "status", "failure", "created_at"])
          .where("participant_id", "in", ids)
          .orderBy("created_at")
          .orderBy("id")
          .execute(),
    ids.length === 0
      ? []
      : db
          .selectFrom("participant_reminder")
          .select(["participant_id", "channel", "status", "failure", "created_at"])
          .where("participant_id", "in", ids)
          .orderBy("created_at")
          .orderBy("id")
          .execute(),
    // A listed guest answers once, so the first response says when.
    ids.length === 0
      ? []
      : db
          .selectFrom("participant_response")
          .select(["participant_id", (eb) => eb.fn.min("created_at").as("answered_at")])
          .where("participant_id", "in", ids)
          .groupBy("participant_id")
          .execute(),
    ids.length === 0
      ? []
      : db
          .selectFrom("absence")
          .select(["participant_id", "start_day", "end_day"])
          .where("participant_id", "in", ids)
          .execute(),
  ]);

  const messagesOf = (participantId: string): SummaryMessage[] =>
    [
      ...invitations
        .filter((row) => row.participant_id === participantId)
        .map((row) => ({ kind: "invitation" as const, ...row })),
      ...reminders
        .filter((row) => row.participant_id === participantId)
        .map((row) => ({ kind: "reminder" as const, ...row })),
    ]
      .map(({ kind, channel, status, failure, created_at }) => ({
        kind,
        channel,
        status,
        failure,
        at: instantFromSql(created_at),
      }))
      .sort((a, b) => Temporal.Instant.compare(a.at, b.at));

  const toGuest = (participant: (typeof participants)[number]): SummaryGuest => {
    const viaGeneralLink = participant.type === "universal";
    // A guest of the general link only exists once they answered, even with nothing left to
    // choose: the answer creates them.
    const answered = viaGeneralLink
      ? participant.created_at
      : answers.find((row) => row.participant_id === participant.id)?.answered_at;
    return {
      id: participant.id,
      name: participant.name,
      email: participant.email,
      safeId: participant.safe_id,
      viaGeneralLink,
      answeredAt: answered ? instantFromSql(answered) : null,
      messages: messagesOf(participant.id),
      absences: absences
        .filter((row) => row.participant_id === participant.id)
        .map((row) => ({ start: dayFromSql(row.start_day), end: dayFromSql(row.end_day) }))
        .sort(compareAbsences),
    };
  };

  return {
    aktenzeichen: appointment.aktenzeichen,
    court: courtName(appointment.court_code) ?? null,
    judge: appointment.judge,
    createdAt: instantFromSql(appointment.created_at),
    status: appointment.status,
    responseDeadline: dayFromSql(appointment.response_deadline),
    minDurationMinutes: appointment.min_duration_minutes,
    confirmed: confirmedWindow(appointment),
    slots: availability.slots,
    // The guests the judge listed first, then those of the general link, each in the order they
    // came.
    guests: [
      ...participants.filter(({ type }) => type !== "universal"),
      ...participants.filter(({ type }) => type === "universal"),
    ].map(toGuest),
  };
}

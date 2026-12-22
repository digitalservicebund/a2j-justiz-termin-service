import { randomBytes } from "node:crypto";

import { sql, type ExpressionBuilder, type Kysely } from "kysely";

import {
  contains,
  isLongEnough,
  remainingFor,
  type RequiredParticipants,
  type Slot,
} from "../../core/domain/availability.ts";
import { dayFromSql, dayToSql, instantToSql } from "../../core/domain/time/sql.ts";
import { confirmedWindow, rowToRange, type TimeRange } from "../../core/domain/time/time-range.ts";
import type { AppointmentStatus, Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { readAvailability } from "./availability.server.ts";
import { ownDraft, touch } from "./drafts.server.ts";

export type Appointment = {
  id: string;
  aktenzeichen: string;
  // The shortest a time slot may be. Drafts may not have it yet.
  minDurationMinutes?: number | null;
  // The code of the court in GDS.Gerichte. Drafts may not have it yet, nor may older Terminanfragen.
  courtCode?: string | null;
  // The Rückmeldedatum, a Berlin day. Drafts may not have it yet, nor may Terminanfragen from
  // before it existed.
  responseDeadline?: Temporal.PlainDate | null;
  slots: Slot[];
  status: AppointmentStatus;
  // The secret of the universal survey link. Drafts have none; it is set when they are published.
  universalToken?: string | null;
  // The chosen window, once the appointment is confirmed. It lies within one of the slots.
  confirmedSlot?: TimeRange | null;
};

// What the judge enters about the proceeding itself, on the first page, and the court of the judge,
// which the draft takes over. Without a court code the court of the draft stays as it is, and so
// do its minimum duration and its Rückmeldedatum without one.
export type DraftDetails = {
  aktenzeichen: string;
  minDurationMinutes?: number | null;
  courtCode?: string | null;
  responseDeadline?: Temporal.PlainDate | null;
};

// A draft starts with just the details of the proceeding. Its time slots are added one at a time,
// and it is published once the judge confirms the review.
export async function createDraftAppointment(
  db: Kysely<Database>,
  userId: string,
  { aktenzeichen, minDurationMinutes, courtCode, responseDeadline }: DraftDetails,
): Promise<string> {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen,
      min_duration_minutes: minDurationMinutes ?? null,
      court_code: courtCode ?? null,
      response_deadline: dayToSql(responseDeadline ?? null),
      status: "draft",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  logAudit("appointment.created", { actorId: userId, appointmentId: id });
  return id;
}

// Returns false when the user has no such draft.
export async function updateDraftDetails(
  db: Kysely<Database>,
  userId: string,
  id: string,
  { aktenzeichen, minDurationMinutes, courtCode, responseDeadline }: DraftDetails,
): Promise<boolean> {
  const updated = await db
    .updateTable("appointment")
    .set({
      aktenzeichen,
      ...(minDurationMinutes === undefined ? {} : { min_duration_minutes: minDurationMinutes }),
      ...(courtCode === undefined ? {} : { court_code: courtCode }),
      ...(responseDeadline === undefined ? {} : { response_deadline: dayToSql(responseDeadline) }),
      updated_at: new Date(),
    })
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .where("status", "=", "draft")
    .returning("id")
    .executeTakeFirst();
  return Boolean(updated);
}

// Returns false when the user has no such draft.
export async function addDraftSlot(
  db: Kysely<Database>,
  userId: string,
  id: string,
  { start, end }: TimeRange,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    if (!(await ownDraft(trx, userId, id).executeTakeFirst())) return false;
    await trx
      .insertInto("time_slot")
      .values({ appointment_id: id, start_time: instantToSql(start), end_time: instantToSql(end) })
      .execute();
    await touch(trx, id);
    return true;
  });
}

// Adds several time slots at once, all or none. Returns false when the user has no such draft.
export async function addDraftSlots(
  db: Kysely<Database>,
  userId: string,
  id: string,
  ranges: readonly TimeRange[],
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    if (!(await ownDraft(trx, userId, id).executeTakeFirst())) return false;
    if (ranges.length > 0) {
      await trx
        .insertInto("time_slot")
        .values(
          ranges.map(({ start, end }) => ({
            appointment_id: id,
            start_time: instantToSql(start),
            end_time: instantToSql(end),
          })),
        )
        .execute();
    }
    await touch(trx, id);
    return true;
  });
}

// Returns false when the user has no such draft or the draft has no such slot.
export async function updateDraftSlot(
  db: Kysely<Database>,
  userId: string,
  id: string,
  slotId: string,
  { start, end }: TimeRange,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    if (!(await ownDraft(trx, userId, id).executeTakeFirst())) return false;
    const updated = await trx
      .updateTable("time_slot")
      .set({ start_time: instantToSql(start), end_time: instantToSql(end) })
      .where("id", "=", slotId)
      .where("appointment_id", "=", id)
      .returning("id")
      .executeTakeFirst();
    if (!updated) return false;
    await touch(trx, id);
    return true;
  });
}

// Returns false when the user has no such draft or the draft has no such slot.
export async function deleteDraftSlot(
  db: Kysely<Database>,
  userId: string,
  id: string,
  slotId: string,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    if (!(await ownDraft(trx, userId, id).executeTakeFirst())) return false;
    const deleted = await trx
      .deleteFrom("time_slot")
      .where("id", "=", slotId)
      .where("appointment_id", "=", id)
      .returning("id")
      .executeTakeFirst();
    if (!deleted) return false;
    await touch(trx, id);
    return true;
  });
}

// Removes a draft that nothing was entered into, so that giving up leaves no empty entry in the
// overview. A draft with an Aktenzeichen, a minimum duration, a time slot or a person is kept. The
// Rückmeldedatum does not count: the page proposes one, so the judge did not enter it. Returns
// whether a draft was removed.
export async function deleteDraftIfEmpty(
  db: Kysely<Database>,
  userId: string,
  id: string,
): Promise<boolean> {
  const deleted = await db
    .deleteFrom("appointment")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .where("status", "=", "draft")
    .where(sql<boolean>`btrim(aktenzeichen) = ''`)
    .where("min_duration_minutes", "is", null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb.selectFrom("time_slot").select("id").whereRef("appointment_id", "=", "appointment.id"),
        ),
      ),
    )
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom("participant")
            .select("id")
            .whereRef("appointment_id", "=", "appointment.id"),
        ),
      ),
    )
    .returning("id")
    .executeTakeFirst();
  return Boolean(deleted);
}

// Returns undefined for unknown appointments and for those of other users.
export async function getAppointment(
  db: Kysely<Database>,
  userId: string,
  id: string,
): Promise<Appointment | undefined> {
  const appointment = await db
    .selectFrom("appointment")
    .select([
      "id",
      "aktenzeichen",
      "status",
      "min_duration_minutes",
      "court_code",
      "response_deadline",
      "universal_token",
      "confirmed_start_time",
      "confirmed_end_time",
    ])
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (!appointment) return undefined;

  const slots = await db
    .selectFrom("time_slot")
    .select(["id", "start_time", "end_time"])
    .where("appointment_id", "=", id)
    .orderBy("start_time")
    .execute();

  return {
    id: appointment.id,
    aktenzeichen: appointment.aktenzeichen,
    status: appointment.status,
    minDurationMinutes: appointment.min_duration_minutes,
    courtCode: appointment.court_code,
    responseDeadline: dayFromSql(appointment.response_deadline),
    universalToken: appointment.universal_token,
    slots: slots.map((slot) => ({ id: slot.id, ...rowToRange(slot) })),
    confirmedSlot: confirmedWindow(appointment),
  };
}

// Confirms the window for an open appointment. The window has to lie within a remaining window, so
// that every required participant who answered is available, and be long enough for the
// appointment. The judge decides whose attendance is required (Teilnahmepflicht); by default it is
// everyone. Returns false when the user has no such open appointment or the window does not fit.
export async function confirmAppointment(
  db: Kysely<Database>,
  userId: string,
  id: string,
  window: TimeRange,
  required: RequiredParticipants = "all",
): Promise<boolean> {
  const { start, end } = window;
  const confirmed = await db.transaction().execute(async (trx) => {
    // Answers are saved under a lock on the same row, so none can arrive between the check and the
    // confirmation.
    const open = await trx
      .selectFrom("appointment")
      .select("id")
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .where("status", "=", "open")
      .forUpdate()
      .executeTakeFirst();
    if (!open) return false;

    const availability = await readAvailability(trx, id);
    const slot = remainingFor(availability.slots, required, availability.minDurationMinutes).find(
      (remaining) => contains(remaining, window),
    );
    if (!slot || !isLongEnough(window, availability.minDurationMinutes)) return false;

    const updated = await trx
      .updateTable("appointment")
      .set({
        status: "confirmed",
        confirmed_slot_id: slot.slotId,
        confirmed_start_time: instantToSql(start),
        confirmed_end_time: instantToSql(end),
        updated_at: new Date(),
      })
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .where("status", "=", "open")
      .returning("id")
      .executeTakeFirst();
    return Boolean(updated);
  });
  if (confirmed) logAudit("appointment.confirmed", { actorId: userId, appointmentId: id });
  return confirmed;
}

// Publishing also issues the token of the universal survey link.
// Returns false when the user has no draft with this id.
export async function publishAppointment(
  db: Kysely<Database>,
  userId: string,
  id: string,
): Promise<boolean> {
  const published = await db
    .updateTable("appointment")
    .set({
      status: "open",
      universal_token: randomBytes(24).toString("base64url"),
      updated_at: new Date(),
    })
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .where("status", "=", "draft")
    .returning("id")
    .executeTakeFirst();
  if (published) logAudit("appointment.published", { actorId: userId, appointmentId: id });
  return Boolean(published);
}

// Takes the SEQUENCE for the next calendar file of the appointment. One statement raises and reads
// the counter, so concurrent mails never share a number; the row stays locked until the surrounding
// transaction ends. Returns undefined for an unknown appointment.
export async function nextCalendarSequence(
  db: Kysely<Database>,
  id: string,
): Promise<number | undefined> {
  const row = await db
    .updateTable("appointment")
    .set((eb) => ({ calendar_sequence: eb("calendar_sequence", "+", 1) }))
    .where("id", "=", id)
    .returning("calendar_sequence")
    .executeTakeFirst();
  return row?.calendar_sequence;
}

export type AppointmentSummary = {
  id: string;
  aktenzeichen: string;
  courtCode: string | null;
  // The Rückmeldedatum, a Berlin day, if it has one.
  responseDeadline: Temporal.PlainDate | null;
  status: AppointmentStatus;
  // The chosen window, once the appointment is confirmed.
  confirmedSlot: TimeRange | null;
  // How many people answered so far, behind personal links and the universal link.
  responses: number;
  // Whether everyone the judge invited answered. False without invited guests, as anyone with the
  // universal link could still answer.
  allAnswered: boolean;
};

// Whether the participant of the row has answered.
const answered = (eb: ExpressionBuilder<Database, "participant">) =>
  eb.exists(
    eb
      .selectFrom("participant_response")
      .select("participant_response.id")
      .whereRef("participant_response.participant_id", "=", "participant.id"),
  );

// The user's own appointments, newest first.
export async function listAppointments(
  db: Kysely<Database>,
  userId: string,
): Promise<AppointmentSummary[]> {
  const rows = await db
    .selectFrom("appointment")
    .select([
      "appointment.id",
      "appointment.aktenzeichen",
      "appointment.court_code",
      "appointment.response_deadline",
      "appointment.status",
      "appointment.confirmed_start_time",
      "appointment.confirmed_end_time",
      // A participant has answered once there is a response of theirs.
      (eb) =>
        eb
          .selectFrom("participant")
          .select(eb.fn.countAll<string>().as("count"))
          .whereRef("participant.appointment_id", "=", "appointment.id")
          .where(answered)
          .as("responses"),
      (eb) =>
        eb
          .selectFrom("participant")
          .select(eb.fn.countAll<string>().as("count"))
          .whereRef("participant.appointment_id", "=", "appointment.id")
          .where("participant.type", "=", "individual")
          .as("invited"),
      (eb) =>
        eb
          .selectFrom("participant")
          .select(eb.fn.countAll<string>().as("count"))
          .whereRef("participant.appointment_id", "=", "appointment.id")
          .where("participant.type", "=", "individual")
          .where((inner) => inner.not(answered(inner)))
          .as("waiting_for"),
    ])
    .where("appointment.user_id", "=", userId)
    .orderBy("appointment.created_at", "desc")
    .orderBy("appointment.id")
    .execute();

  return rows.map(
    ({
      confirmed_start_time,
      confirmed_end_time,
      court_code,
      response_deadline,
      responses,
      invited,
      waiting_for,
      ...appointment
    }) => ({
      ...appointment,
      courtCode: court_code,
      responseDeadline: dayFromSql(response_deadline),
      confirmedSlot: confirmedWindow({ confirmed_start_time, confirmed_end_time }),
      responses: Number(responses ?? 0),
      allAnswered: Number(invited ?? 0) > 0 && Number(waiting_for ?? 0) === 0,
    }),
  );
}

import type { Kysely } from "kysely";

import { compareAbsences, type Absence, type AbsenceDays } from "../../core/domain/absence.ts";
import { dayFromSql, dayToSql } from "../../core/domain/time/sql.ts";
import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { participantName } from "./participants.server.ts";

// The Abwesenheiten guests share after answering a Terminanfrage. Every function takes the
// participant whose Abwesenheiten they are, so a guest only ever reads or changes their own.

type Executor = Kysely<Database>;

type Row = { id: string; start_day: string; end_day: string };

const toAbsence = ({ id, start_day, end_day }: Row): Absence => ({
  id,
  start: dayFromSql(start_day),
  end: dayFromSql(end_day),
});

const columns = ["absence.id", "absence.start_day", "absence.end_day"] as const;

// The guest's Abwesenheiten, by start.
export async function listAbsences(db: Executor, participantId: string): Promise<Absence[]> {
  const rows = await db
    .selectFrom("absence")
    .select(columns)
    .where("participant_id", "=", participantId)
    .execute();
  return rows.map(toAbsence).sort(compareAbsences);
}

export async function addAbsence(
  db: Executor,
  participantId: string,
  { start, end }: AbsenceDays,
): Promise<Absence> {
  const row = await db
    .insertInto("absence")
    .values({ participant_id: participantId, start_day: dayToSql(start), end_day: dayToSql(end) })
    .returning(columns)
    .executeTakeFirstOrThrow();
  logAudit("absence.added", { actorId: participantId, participantId, absenceId: row.id });
  return toAbsence(row);
}

// False when the guest has no Abwesenheit with this id.
export async function updateAbsence(
  db: Executor,
  participantId: string,
  id: string,
  { start, end }: AbsenceDays,
): Promise<boolean> {
  const result = await db
    .updateTable("absence")
    .set({ start_day: dayToSql(start), end_day: dayToSql(end), updated_at: new Date() })
    .where("id", "=", id)
    .where("participant_id", "=", participantId)
    .executeTakeFirst();
  const changed = result.numUpdatedRows > 0n;
  if (changed)
    logAudit("absence.changed", { actorId: participantId, participantId, absenceId: id });
  return changed;
}

// False when the guest has no Abwesenheit with this id.
export async function deleteAbsence(
  db: Executor,
  participantId: string,
  id: string,
): Promise<boolean> {
  const result = await db
    .deleteFrom("absence")
    .where("id", "=", id)
    .where("participant_id", "=", participantId)
    .executeTakeFirst();
  const deleted = result.numDeletedRows > 0n;
  if (deleted)
    logAudit("absence.deleted", { actorId: participantId, participantId, absenceId: id });
  return deleted;
}

// The Abwesenheiten of everyone who shared some for the appointment, by name, for the judge.
export type SharedAbsences = { participantId: string; name: string; absences: Absence[] };

export async function listAppointmentAbsences(
  db: Executor,
  appointmentId: string,
): Promise<SharedAbsences[]> {
  const rows = await db
    .selectFrom("absence")
    .innerJoin("participant", "participant.id", "absence.participant_id")
    .select([...columns, "participant.id as participant_id", participantName])
    .where("participant.appointment_id", "=", appointmentId)
    .execute();

  const byParticipant = new Map<string, SharedAbsences>();
  for (const row of rows) {
    const shared = byParticipant.get(row.participant_id) ?? {
      participantId: row.participant_id,
      name: row.name,
      absences: [],
    };
    shared.absences.push(toAbsence(row));
    byParticipant.set(row.participant_id, shared);
  }
  return [...byParticipant.values()]
    .map((shared) => ({ ...shared, absences: shared.absences.sort(compareAbsences) }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

// The judge who sent the Terminanfrage. Undefined for an unknown appointment.
export async function getAppointmentJudgeId(
  db: Executor,
  appointmentId: string,
): Promise<string | undefined> {
  const row = await db
    .selectFrom("appointment")
    .select("user_id")
    .where("id", "=", appointmentId)
    .executeTakeFirst();
  return row?.user_id;
}

import type { Kysely } from "kysely";

import {
  compareSitzungstage,
  isWeekday,
  type HearingHours,
  type HearingSchedule,
  type Sitzungstag,
  type SitzungstagEntry,
} from "../../core/domain/sitzungstag.ts";
import { fromSqlTime, toSqlTime } from "../../core/domain/time/time-of-day.ts";
import type { Database } from "../../database/types.ts";

type Times = { start_time: string | null; end_time: string | null };
type Row = Times & { id: string; weekday: number };

// Both times or neither: the database allows nothing else.
const toHours = (start: string | null, end: string | null): HearingHours | null =>
  start === null || end === null ? null : { start: fromSqlTime(start), end: fromSqlTime(end) };

const fromHours = (hours: HearingHours | null): Times => ({
  start_time: hours ? toSqlTime(hours.start) : null,
  end_time: hours ? toSqlTime(hours.end) : null,
});

function toSitzungstag({ id, weekday, start_time, end_time }: Row): Sitzungstag {
  // The database only holds 1 to 5, so anything else is a broken row.
  if (!isWeekday(weekday)) throw new Error(`Sitzungstag ${id} has weekday ${weekday}`);
  return { id, weekday, hours: toHours(start_time, end_time) };
}

const columns = ["id", "weekday", "start_time", "end_time"] as const;

const toRow = ({ weekday, hours }: SitzungstagEntry) => ({ weekday, ...fromHours(hours) });

// The judge's Sitzungstage, by weekday.
export async function listSitzungstage(db: Kysely<Database>, userId: string) {
  const rows = await db
    .selectFrom("sitzungstag")
    .select(columns)
    .where("user_id", "=", userId)
    .execute();
  return rows.map(toSitzungstag).sort(compareSitzungstage);
}

export async function addSitzungstag(
  db: Kysely<Database>,
  userId: string,
  entry: SitzungstagEntry,
): Promise<Sitzungstag> {
  const row = await db
    .insertInto("sitzungstag")
    .values({ user_id: userId, ...toRow(entry) })
    .returning(columns)
    .executeTakeFirstOrThrow();
  return toSitzungstag(row);
}

// False when the judge has no Sitzungstag with this id.
export async function updateSitzungstag(
  db: Kysely<Database>,
  userId: string,
  id: string,
  entry: SitzungstagEntry,
): Promise<boolean> {
  const result = await db
    .updateTable("sitzungstag")
    .set({ ...toRow(entry), updated_at: new Date() })
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return result.numUpdatedRows > 0n;
}

// False when the judge has no Sitzungstag with this id.
export async function deleteSitzungstag(
  db: Kysely<Database>,
  userId: string,
  id: string,
): Promise<boolean> {
  const result = await db
    .deleteFrom("sitzungstag")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return result.numDeletedRows > 0n;
}

// The judge's general Verhandlungszeiten. Null when the judge has none.
export async function getHearingHours(
  db: Kysely<Database>,
  userId: string,
): Promise<HearingHours | null> {
  const row = await db
    .selectFrom("richter")
    .select(["hearing_start_time", "hearing_end_time"])
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row ? toHours(row.hearing_start_time, row.hearing_end_time) : null;
}

// Stores the judge's general Verhandlungszeiten, or removes them with null. Creates the richter row
// if there is none and leaves the rest alone.
export async function setHearingHours(
  db: Kysely<Database>,
  userId: string,
  hours: HearingHours | null,
): Promise<void> {
  const { start_time, end_time } = fromHours(hours);
  const values = { hearing_start_time: start_time, hearing_end_time: end_time };
  await db
    .insertInto("richter")
    .values({ user_id: userId, ...values })
    .onConflict((oc) => oc.column("user_id").doUpdateSet({ ...values, updated_at: new Date() }))
    .execute();
}

// When the judge holds hearings: the general Verhandlungszeiten and the Sitzungstage. Pass it to
// hearingHoursOn() and isSitzungstag() of core/domain/sitzungstag.ts.
export async function getHearingSchedule(
  db: Kysely<Database>,
  userId: string,
): Promise<HearingSchedule & { sitzungstage: Sitzungstag[] }> {
  const [hours, sitzungstage] = await Promise.all([
    getHearingHours(db, userId),
    listSitzungstage(db, userId),
  ]);
  return { hours, sitzungstage };
}

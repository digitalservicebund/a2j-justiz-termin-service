import type { Kysely } from "kysely";

import {
  notificationSettings,
  type NotificationSettings,
} from "../../core/domain/notification-settings.ts";
import { responseWorkingDays } from "../../core/domain/response-deadline.ts";
import { instantToSql } from "../../core/domain/time/sql.ts";
import type { Database } from "../../database/types.ts";

// The court of the user, as a code of GDS.Gerichte. Null when no administrator has assigned one.
export async function getCourt(db: Kysely<Database>, userId: string): Promise<string | null> {
  const row = await db
    .selectFrom("richter")
    .select("court_code")
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row?.court_code ?? null;
}

// Sets the court of the user and moves the user's drafts to it, so a draft always belongs to the
// court of its judge. Sent Terminanfragen keep the court they were sent with. Run it in the
// transaction that changes the user. Returns the court the user had before.
export async function setCourt(
  db: Kysely<Database>,
  userId: string,
  courtCode: string,
): Promise<{ previous: string | null; movedDrafts: number }> {
  const previous = await getCourt(db, userId);
  await db
    .insertInto("richter")
    .values({ user_id: userId, court_code: courtCode })
    .onConflict((oc) =>
      oc.column("user_id").doUpdateSet({ court_code: courtCode, updated_at: new Date() }),
    )
    .execute();
  const moved = await db
    .updateTable("appointment")
    .set({ court_code: courtCode, updated_at: new Date() })
    .where("user_id", "=", userId)
    .where("status", "=", "draft")
    .where((eb) => eb.or([eb("court_code", "is", null), eb("court_code", "!=", courtCode)]))
    .executeTakeFirst();
  return { previous, movedDrafts: Number(moved.numUpdatedRows) };
}

// Which e-mails the user gets about answers: what they chose, else the defaults.
export async function getNotificationSettings(
  db: Kysely<Database>,
  userId: string,
): Promise<NotificationSettings> {
  const row = await db
    .selectFrom("richter")
    .select(["notify_on_finished", "notify_on_each_answer", "notify_on_deadline_reached"])
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return notificationSettings(row);
}

// The settings of the judge of the appointment, who gets the e-mails about its answers. Undefined
// for an unknown appointment.
export async function getJudgeNotificationSettings(
  db: Kysely<Database>,
  appointmentId: string,
): Promise<NotificationSettings | undefined> {
  const row = await db
    .selectFrom("appointment")
    .leftJoin("richter", "richter.user_id", "appointment.user_id")
    .select([
      "richter.notify_on_finished",
      "richter.notify_on_each_answer",
      "richter.notify_on_deadline_reached",
    ])
    .where("appointment.id", "=", appointmentId)
    .executeTakeFirst();
  if (!row) return undefined;
  const { notify_on_finished, notify_on_each_answer, notify_on_deadline_reached } = row;
  // Without a richter row the left join leaves the columns empty.
  return notificationSettings(
    notify_on_finished === null ||
      notify_on_each_answer === null ||
      notify_on_deadline_reached === null
      ? undefined
      : { notify_on_finished, notify_on_each_answer, notify_on_deadline_reached },
  );
}

// Stores which e-mails the user gets about answers. Creates the richter row if there is none and
// leaves the court alone.
export async function setNotificationSettings(
  db: Kysely<Database>,
  userId: string,
  { onFinished, onEachAnswer, onDeadlineReached }: NotificationSettings,
): Promise<void> {
  const settings = {
    notify_on_finished: onFinished,
    notify_on_each_answer: onEachAnswer,
    notify_on_deadline_reached: onDeadlineReached,
  };
  await db
    .insertInto("richter")
    .values({ user_id: userId, ...settings })
    .onConflict((oc) => oc.column("user_id").doUpdateSet({ ...settings, updated_at: new Date() }))
    .execute();
}

// How many working days after today the draft page proposes as the Rückmeldedatum: what the user
// chose, else the default.
export async function getResponseWorkingDays(
  db: Kysely<Database>,
  userId: string,
): Promise<number> {
  const row = await db
    .selectFrom("richter")
    .select("response_working_days")
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return responseWorkingDays(row);
}

// Stores the number of working days. Creates the richter row if there is none and leaves the rest
// alone.
export async function setResponseWorkingDays(
  db: Kysely<Database>,
  userId: string,
  days: number,
): Promise<void> {
  await db
    .insertInto("richter")
    .values({ user_id: userId, response_working_days: days })
    .onConflict((oc) =>
      oc.column("user_id").doUpdateSet({ response_working_days: days, updated_at: new Date() }),
    )
    .execute();
}

// Whether the user finished the setup (Einrichtung). False without a richter row.
export async function hasCompletedSetup(db: Kysely<Database>, userId: string): Promise<boolean> {
  const row = await db
    .selectFrom("richter")
    .select("setup_completed_at")
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Boolean(row?.setup_completed_at);
}

// Records that the user finished the setup. Keeps the first time when the user runs it again.
// Creates the richter row if there is none and leaves the rest alone.
export async function completeSetup(
  db: Kysely<Database>,
  userId: string,
  now: Temporal.Instant,
): Promise<void> {
  const at = instantToSql(now);
  await db
    .insertInto("richter")
    .values({ user_id: userId, setup_completed_at: at })
    .onConflict((oc) =>
      oc.column("user_id").doUpdateSet((eb) => ({
        setup_completed_at: eb.fn.coalesce("richter.setup_completed_at", eb.val(at)),
        updated_at: at,
      })),
    )
    .execute();
}

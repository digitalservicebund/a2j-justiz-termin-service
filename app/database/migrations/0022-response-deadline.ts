import { sql, type Kysely } from "kysely";

// The Rückmeldedatum: the last day on which the guests of a Terminumfrage are asked to answer.
//
// - appointment.response_deadline: a Berlin calendar day. The deadline ends at 23:59 Berlin time
//   on that day. Terminumfragen from before this migration have none, and none is made up for
//   them: the pages leave the line out and never show the deadline as reached. A draft gets one
//   when the judge goes on from the draft page, which requires it.
// - appointment.reminder_sent_at, appointment.deadline_notified_at: for the nightly job that will
//   remind the guests on the deadline day and tell the judge the day after, so that each e-mail
//   goes out at most once per Terminumfrage. Nothing writes them yet.
// - richter.response_working_days: how many working days after today the draft page proposes as
//   the deadline, 0 to 60.
// - richter.notify_on_deadline_reached: whether the judge wants an e-mail once the deadline is
//   reached. Stored only, until the nightly job sends it.
//
// The column defaults are the same as the defaults in code (core/domain/response-deadline.ts and
// core/domain/notification-settings.ts), which apply to judges without a richter row.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("appointment")
    .addColumn("response_deadline", "date")
    .addColumn("reminder_sent_at", "timestamptz")
    .addColumn("deadline_notified_at", "timestamptz")
    .execute();
  await db.schema
    .alterTable("richter")
    .addColumn("response_working_days", "integer", (col) => col.notNull().defaultTo(5))
    .addColumn("notify_on_deadline_reached", "boolean", (col) => col.notNull().defaultTo(true))
    .execute();
  await db.schema
    .alterTable("richter")
    .addCheckConstraint(
      "chk_richter_response_working_days",
      sql`response_working_days BETWEEN 0 AND 60`,
    )
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("richter")
    .dropConstraint("chk_richter_response_working_days")
    .execute();
  await db.schema
    .alterTable("richter")
    .dropColumn("notify_on_deadline_reached")
    .dropColumn("response_working_days")
    .execute();
  await db.schema
    .alterTable("appointment")
    .dropColumn("deadline_notified_at")
    .dropColumn("reminder_sent_at")
    .dropColumn("response_deadline")
    .execute();
}

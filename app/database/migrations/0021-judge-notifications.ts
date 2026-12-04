import type { Kysely } from "kysely";

// Judges choose which e-mails they get about the answers to their Terminumfragen.
//
// - richter.notify_on_finished: an e-mail when a Terminumfrage is finished, because every invited
//   guest answered or no window is left. On by default.
// - richter.notify_on_each_answer: an e-mail for every answer. Off by default, also for judges from
//   before this migration, who got it until now.
// - appointment.finished_notified_at: when the Terminumfrage was found finished. Set once, whether
//   the judge gets the e-mail or not, so the e-mail goes out at most once per Terminumfrage.
//
// The column defaults are the same as the defaults in code (core/domain/notification-settings.ts),
// which apply to judges without a richter row.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("richter")
    .addColumn("notify_on_finished", "boolean", (col) => col.notNull().defaultTo(true))
    .addColumn("notify_on_each_answer", "boolean", (col) => col.notNull().defaultTo(false))
    .execute();
  await db.schema
    .alterTable("appointment")
    .addColumn("finished_notified_at", "timestamptz")
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("appointment").dropColumn("finished_notified_at").execute();
  await db.schema
    .alterTable("richter")
    .dropColumn("notify_on_each_answer")
    .dropColumn("notify_on_finished")
    .execute();
}

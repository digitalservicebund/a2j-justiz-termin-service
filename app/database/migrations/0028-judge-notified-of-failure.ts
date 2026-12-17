import { sql, type Kysely } from "kysely";

// An invitation or reminder can fail after the judge sent it: an e-mail bounces, the ERV refuses
// it, or the ERV does not reply in time. The daily job tells the judge about each such failure
// once (app/jobs/delivery-failures.ts). judge_notified_at records when it was handled: when the
// judge was told, when the failure needed no notice, or, for an invitation that failed while the
// judge sent it, when the page showed it.
//
// Invitations and reminders that failed or are still pending now count as handled, so the first
// run does not tell judges about failures from before the job existed.
export async function up(db: Kysely<any>): Promise<void> {
  for (const table of ["participant_invitation", "participant_reminder"]) {
    await db.schema.alterTable(table).addColumn("judge_notified_at", "timestamptz").execute();
    await sql`
      update ${sql.table(table)}
      set judge_notified_at = now()
      where status in ('failed', 'pending')
    `.execute(db);
  }
}

export async function down(db: Kysely<any>): Promise<void> {
  for (const table of ["participant_invitation", "participant_reminder"]) {
    await db.schema.alterTable(table).dropColumn("judge_notified_at").execute();
  }
}

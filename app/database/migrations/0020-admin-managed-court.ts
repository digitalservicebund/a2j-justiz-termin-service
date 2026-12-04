import { sql, type Kysely } from "kysely";

// Administrators assign the court of a judge; judges no longer pick one themselves.
//
// - richter.court_code: the one court of the user, renamed from default_court_code. It stays
//   nullable, because judges from before this migration may have none until an administrator
//   assigns one.
// - allowed_domain.court_code: the court that users who sign up through the domain get. Nullable
//   for domains from before this migration; a domain without a court lets nobody sign up.
// - A draft always belongs to the court of its judge, so drafts take over the judge's court. Drafts
//   of judges without a court lose the court they had, as their judge cannot send them anyway.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("richter").renameColumn("default_court_code", "court_code").execute();
  await db.schema.alterTable("allowed_domain").addColumn("court_code", "text").execute();
  await sql`
    update appointment
    set court_code = (select court_code from richter where richter.user_id = appointment.user_id)
    where status = 'draft'
  `.execute(db);
}

// The courts that drafts had before cannot be restored.
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("allowed_domain").dropColumn("court_code").execute();
  await db.schema.alterTable("richter").renameColumn("court_code", "default_court_code").execute();
}

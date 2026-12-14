import { sql, type Kysely } from "kysely";

// On the day of the Rückmeldedatum, the daily job reminds every guest who has not answered yet,
// on each channel their invitation reached them: by e-mail and through the electronic legal
// transport (ERV). Every reminder is kept here, like the invitations in participant_invitation.
// An ERV reminder is pending until the reply of the Basisdienst: ERV Versand with its correlation
// ID settles it; an e-mail is recorded once it went out or failed.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("participant_reminder")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()::text`))
    .addColumn("participant_id", "text", (col) =>
      col.notNull().references("participant.id").onDelete("cascade"),
    )
    .addColumn("channel", "text", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    // Ties an ERV reminder to the reply. Null for e-mail.
    .addColumn("correlation_id", "text")
    // Why it was not delivered: the problem type of the ERV reply, or "not sent".
    .addColumn("failure", "text")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`NOW()`))
    .addCheckConstraint("chk_participant_reminder_channel", sql`channel IN ('email', 'erv')`)
    .addCheckConstraint(
      "chk_participant_reminder_status",
      sql`status IN ('pending', 'sent', 'failed')`,
    )
    .execute();

  await db.schema
    .createIndex("idx_participant_reminder_participant")
    .on("participant_reminder")
    .columns(["participant_id", "created_at"])
    .execute();

  await db.schema
    .createIndex("uq_participant_reminder_correlation_id")
    .on("participant_reminder")
    .column("correlation_id")
    .unique()
    .where("correlation_id", "is not", null)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("uq_participant_reminder_correlation_id").execute();
  await db.schema.dropIndex("idx_participant_reminder_participant").execute();
  await db.schema.dropTable("participant_reminder").execute();
}

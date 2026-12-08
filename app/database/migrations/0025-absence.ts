import { sql, type Kysely } from "kysely";

// The Abwesenheiten a guest shares after answering a Terminanfrage: Berlin calendar days on which
// they cannot come to court. One row is a single day (start_day = end_day) or a range of days,
// both included. They belong to the guest's participant row and go with it.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("absence")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()::text`))
    .addColumn("participant_id", "text", (col) =>
      col.notNull().references("participant.id").onDelete("cascade"),
    )
    .addColumn("start_day", "date", (col) => col.notNull())
    .addColumn("end_day", "date", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`NOW()`))
    .addColumn("updated_at", "timestamptz", (col) => col.notNull().defaultTo(sql`NOW()`))
    .addCheckConstraint("chk_absence_days", sql`end_day >= start_day`)
    .execute();

  await sql`COMMENT ON COLUMN absence.start_day IS 'Berlin calendar day'`.execute(db);
  await sql`COMMENT ON COLUMN absence.end_day IS 'Berlin calendar day, included'`.execute(db);

  await db.schema
    .createIndex("idx_absence_participant")
    .on("absence")
    .columns(["participant_id", "start_day"])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("absence").execute();
}

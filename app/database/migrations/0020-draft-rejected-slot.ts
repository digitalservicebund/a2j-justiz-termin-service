import { sql, type Kysely } from "kysely";

// The times of the time slots a judge deleted from a draft. Suggested time slots never overlap
// them, because a deleted slot was most likely a bad fit. The rows go with the draft and are never
// shown.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("draft_rejected_slot")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()::text`))
    .addColumn("appointment_id", "text", (col) =>
      col.notNull().references("appointment.id").onDelete("cascade"),
    )
    .addColumn("start_time", "timestamptz", (col) => col.notNull())
    .addColumn("end_time", "timestamptz", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`NOW()`))
    .addCheckConstraint("chk_draft_rejected_slot_duration", sql`end_time > start_time`)
    .execute();

  await db.schema
    .createIndex("idx_draft_rejected_slot_appointment")
    .on("draft_rejected_slot")
    .column("appointment_id")
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("draft_rejected_slot").execute();
}

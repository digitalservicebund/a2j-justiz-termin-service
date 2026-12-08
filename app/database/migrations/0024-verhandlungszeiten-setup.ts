import { sql, type Kysely } from "kysely";

// The new model of a judge's hearing times, and the setup after the first sign-in:
//
// - richter.hearing_start_time, richter.hearing_end_time: the judge's general Verhandlungszeiten,
//   Berlin wall-clock times like the ones of a Sitzungstag. Both or neither.
// - sitzungstag: one row per weekday. Its times become optional: they are the
//   "Abweichende Verhandlungszeiten" of that weekday, which replace the general ones on it. The
//   rows of the old model, where every Sitzungstag had its own times and a weekday could have
//   several, are dropped. Nothing was in production yet.
// - richter.setup_completed_at: when the judge finished the setup (Einrichtung). Until then the
//   overview sends the judge there.
export async function up(db: Kysely<any>): Promise<void> {
  await db.deleteFrom("sitzungstag").execute();
  await db.schema.alterTable("sitzungstag").dropConstraint("chk_sitzungstag_duration").execute();
  await db.schema
    .alterTable("sitzungstag")
    .alterColumn("start_time", (col) => col.dropNotNull())
    .alterColumn("end_time", (col) => col.dropNotNull())
    .execute();
  await db.schema
    .alterTable("sitzungstag")
    .addCheckConstraint(
      "chk_sitzungstag_hours",
      sql`(start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)`,
    )
    .execute();
  await db.schema.dropIndex("idx_sitzungstag_user").execute();
  await db.schema
    .createIndex("uq_sitzungstag_user_weekday")
    .on("sitzungstag")
    .columns(["user_id", "weekday"])
    .unique()
    .execute();

  await db.schema
    .alterTable("richter")
    .addColumn("hearing_start_time", "time")
    .addColumn("hearing_end_time", "time")
    .addColumn("setup_completed_at", "timestamptz")
    .execute();
  await db.schema
    .alterTable("richter")
    .addCheckConstraint(
      "chk_richter_hearing_hours",
      sql`(hearing_start_time IS NULL AND hearing_end_time IS NULL) OR (hearing_start_time IS NOT NULL AND hearing_end_time IS NOT NULL AND hearing_end_time > hearing_start_time)`,
    )
    .execute();
  await sql`COMMENT ON COLUMN richter.hearing_start_time IS 'Berlin wall-clock time'`.execute(db);
  await sql`COMMENT ON COLUMN richter.hearing_end_time IS 'Berlin wall-clock time'`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("richter").dropConstraint("chk_richter_hearing_hours").execute();
  await db.schema
    .alterTable("richter")
    .dropColumn("setup_completed_at")
    .dropColumn("hearing_end_time")
    .dropColumn("hearing_start_time")
    .execute();

  // The old model needs times on every Sitzungstag.
  await db.deleteFrom("sitzungstag").where("start_time", "is", null).execute();
  await db.schema.dropIndex("uq_sitzungstag_user_weekday").execute();
  await db.schema
    .createIndex("idx_sitzungstag_user")
    .on("sitzungstag")
    .columns(["user_id", "weekday", "start_time"])
    .execute();
  await db.schema.alterTable("sitzungstag").dropConstraint("chk_sitzungstag_hours").execute();
  await db.schema
    .alterTable("sitzungstag")
    .alterColumn("start_time", (col) => col.setNotNull())
    .alterColumn("end_time", (col) => col.setNotNull())
    .execute();
  await db.schema
    .alterTable("sitzungstag")
    .addCheckConstraint("chk_sitzungstag_duration", sql`end_time > start_time`)
    .execute();
}

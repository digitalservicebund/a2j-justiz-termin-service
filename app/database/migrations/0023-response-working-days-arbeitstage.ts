import { sql, type Kysely } from "kysely";

// The number of working days for the proposed Rückmeldedatum now counts today as the first one if
// it is a working day (Arbeitstag), so 1 proposes today, and the default becomes 3.
//
// - richter.response_working_days: default 3 instead of 5, and 1 to 60 instead of 0 to 60.
// - Judges at 5 move to 3. The old default cannot be told apart from a 5 chosen on purpose, so a
//   judge who chose 5 moves too.
// - Judges at 0 move to 1, which keeps "today".
// - Every other number stays as it is, so it now proposes one working day earlier than before.
//
// The column default is the same as the default in code (core/domain/response-deadline.ts), which
// applies to judges without a richter row.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("richter")
    .dropConstraint("chk_richter_response_working_days")
    .execute();
  await moveToArbeitstage(db);
  await db.schema
    .alterTable("richter")
    .alterColumn("response_working_days", (col) => col.setDefault(3))
    .execute();
  await db.schema
    .alterTable("richter")
    .addCheckConstraint(
      "chk_richter_response_working_days",
      sql`response_working_days BETWEEN 1 AND 60`,
    )
    .execute();
}

// Moves the stored numbers to the new counting: 5 to 3 and 0 to 1. Exported for the E2E spec that
// checks it.
export async function moveToArbeitstage(db: Kysely<any>): Promise<void> {
  await sql`
    update richter
    set response_working_days = case response_working_days when 5 then 3 else 1 end,
      updated_at = now()
    where response_working_days in (0, 5)
  `.execute(db);
}

// Restores the old default and range. The numbers stay as they are: 3 and 1 are valid before too,
// and which of them were 5 or 0 is not known any more.
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("richter")
    .dropConstraint("chk_richter_response_working_days")
    .execute();
  await db.schema
    .alterTable("richter")
    .alterColumn("response_working_days", (col) => col.setDefault(5))
    .execute();
  await db.schema
    .alterTable("richter")
    .addCheckConstraint(
      "chk_richter_response_working_days",
      sql`response_working_days BETWEEN 0 AND 60`,
    )
    .execute();
}

import { sql, type Kysely } from "kysely";

// A Terminanfrage is no longer closed when no window is left for everyone: guests now see every
// proposed window, whatever the others answered, and the judge chooses from what the answers leave.
// Terminanfragen closed that way open again. They keep finished_notified_at, as the judge was told.
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    update appointment
    set status = 'open', updated_at = now()
    where status = 'cancelled'
  `.execute(db);
}

// Which of the open Terminanfragen were closed before cannot be told any more, so they stay open.
export async function down(): Promise<void> {}

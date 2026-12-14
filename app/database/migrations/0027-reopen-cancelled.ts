import { sql, type Kysely } from "kysely";

// A Terminanfrage is no longer closed when no window is left for everyone: guests now see every
// proposed window, whatever the others answered, and the judge chooses from what the answers leave.
// Terminanfragen closed that way open again. They keep finished_notified_at, as the judge was told.
//
// The daily job (0026) tells the judge about every open Terminanfrage whose Rückmeldedatum has
// passed, also late. For the ones reopened here whose deadline is already over, that notice would
// come out of the blue for a Terminanfrage that was closed when the job did not exist yet, so it is
// marked as handled. One with a deadline still to come gets its reminders and notice as usual.
// "Already over" uses the database's current date: around midnight that may differ from Berlin by
// a day, and then the Terminanfrage whose deadline just passed gets its notice in time, as any
// other. The image has no time helpers for migrations (see Dockerfile).
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    update appointment
    set status = 'open',
        updated_at = now(),
        deadline_notified_at = case
          when response_deadline < current_date
            then coalesce(deadline_notified_at, now())
          else deadline_notified_at
        end
    where status = 'cancelled'
  `.execute(db);
}

// Which of the open Terminanfragen were closed before cannot be told any more, so they stay open.
export async function down(): Promise<void> {}

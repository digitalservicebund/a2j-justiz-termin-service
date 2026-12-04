import type { Kysely } from "kysely";

import type { Database } from "../../database/types.ts";

// The court of the user, as a code of GDS.Gerichte. Null when no administrator has assigned one.
export async function getCourt(db: Kysely<Database>, userId: string): Promise<string | null> {
  const row = await db
    .selectFrom("richter")
    .select("court_code")
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row?.court_code ?? null;
}

// Sets the court of the user and moves the user's drafts to it, so a draft always belongs to the
// court of its judge. Sent Terminumfragen keep the court they were sent with. Run it in the
// transaction that changes the user. Returns the court the user had before.
export async function setCourt(
  db: Kysely<Database>,
  userId: string,
  courtCode: string,
): Promise<{ previous: string | null; movedDrafts: number }> {
  const previous = await getCourt(db, userId);
  await db
    .insertInto("richter")
    .values({ user_id: userId, court_code: courtCode })
    .onConflict((oc) =>
      oc.column("user_id").doUpdateSet({ court_code: courtCode, updated_at: new Date() }),
    )
    .execute();
  const moved = await db
    .updateTable("appointment")
    .set({ court_code: courtCode, updated_at: new Date() })
    .where("user_id", "=", userId)
    .where("status", "=", "draft")
    .where((eb) => eb.or([eb("court_code", "is", null), eb("court_code", "!=", courtCode)]))
    .executeTakeFirst();
  return { previous, movedDrafts: Number(moved.numUpdatedRows) };
}

import type { Kysely } from "kysely";

import { isPilotFeature, type PilotFeature } from "../../core/domain/pilot-feature.ts";
import type { Database } from "../../database/types.ts";

// The pilot features the user switched on. Rows of features that no longer exist are left out.
export async function listPilotFeatures(
  db: Kysely<Database>,
  userId: string,
): Promise<PilotFeature[]> {
  const rows = await db
    .selectFrom("pilot_feature")
    .select("feature")
    .where("user_id", "=", userId)
    .execute();
  return rows.map(({ feature }) => feature).filter(isPilotFeature);
}

// Switches on exactly the given features and all others off.
export async function setPilotFeatures(
  db: Kysely<Database>,
  userId: string,
  features: readonly PilotFeature[],
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom("pilot_feature").where("user_id", "=", userId).execute();
    if (features.length === 0) return;
    await trx
      .insertInto("pilot_feature")
      .values(features.map((feature) => ({ user_id: userId, feature })))
      .execute();
  });
}

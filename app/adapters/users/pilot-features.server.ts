import type { Kysely } from "kysely";

import {
  enabledPilotFeatures,
  PILOT_FEATURES,
  type PilotFeature,
} from "../../core/domain/pilot-feature.ts";
import type { Database } from "../../database/types.ts";

// The pilot features that are on for the user: the ones they chose, else the defaults.
export async function listPilotFeatures(
  db: Kysely<Database>,
  userId: string,
): Promise<PilotFeature[]> {
  const rows = await db
    .selectFrom("pilot_feature")
    .select(["feature", "enabled"])
    .where("user_id", "=", userId)
    .execute();
  return enabledPilotFeatures(rows);
}

// Whether one pilot feature is on for the user, for loaders and actions that act on it.
export async function isPilotFeatureEnabled(
  db: Kysely<Database>,
  userId: string,
  feature: PilotFeature,
): Promise<boolean> {
  return (await listPilotFeatures(db, userId)).includes(feature);
}

// Records the user's choice for every feature: the given ones on, all others off.
export async function setPilotFeatures(
  db: Kysely<Database>,
  userId: string,
  features: readonly PilotFeature[],
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom("pilot_feature").where("user_id", "=", userId).execute();
    await trx
      .insertInto("pilot_feature")
      .values(
        PILOT_FEATURES.map((feature) => ({
          user_id: userId,
          feature,
          enabled: features.includes(feature),
        })),
      )
      .execute();
  });
}

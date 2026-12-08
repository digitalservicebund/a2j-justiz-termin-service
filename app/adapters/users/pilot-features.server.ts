import type { Kysely } from "kysely";

import { enabledPilotFeatures, type PilotFeature } from "../../core/domain/pilot-feature.ts";
import type { Database } from "../../database/types.ts";

// Whether one pilot feature is on, for loaders and actions that act on it. Pilot features are
// switched in code and are the same for every user, so the database and the user are not asked.
// The choices that users made earlier stay in the table pilot_feature and are ignored.
export async function isPilotFeatureEnabled(
  _db: Kysely<Database>,
  _userId: string,
  feature: PilotFeature,
): Promise<boolean> {
  return enabledPilotFeatures().includes(feature);
}

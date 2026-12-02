import { hasPilotFeature } from "~/adapters/users/pilot-features.server";
import { getDb } from "~/database/database";
import { draftPath, slotsStepPath } from "~/lib/web/paths";

// With the pilot feature "terminumfrage-wizard", a draft is created in two steps: first the
// details and the persons, then the time slots.
export const usesWizard = (userId: string) =>
  hasPilotFeature(getDb(), userId, "terminumfrage-wizard");

// The page that lists the time slots of a draft: the second step of the wizard, or the one page of
// the form without it.
export async function slotsHomePath(userId: string, id: string): Promise<string> {
  return (await usesWizard(userId)) ? slotsStepPath(id) : draftPath(id);
}

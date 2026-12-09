import {
  deleteSitzungstag,
  getHearingHours,
  listSitzungstage,
  setHearingHours,
} from "~/adapters/users/sitzungstage.server";
import { getDb } from "~/database/database";
import { notFound } from "~/lib/web/responses";

import { toSitzungstagRow } from "./hearing-schedule";
import {
  parseHoursForm,
  toHoursInput,
  validateHours,
  type HoursErrors,
  type HoursInput,
} from "./schema";

// What the settings and the setup show of the judge's Verhandlungszeiten and Sitzungstage.
export async function loadHearingSchedule(userId: string) {
  const db = getDb();
  const [hours, sitzungstage] = await Promise.all([
    getHearingHours(db, userId),
    listSitzungstage(db, userId),
  ]);
  return { hours: toHoursInput(hours), rows: sitzungstage.map(toSitzungstagRow) };
}

export type RejectedHours = { values: HoursInput; errors: HoursErrors };

// Stores the general Verhandlungszeiten of the form, or none when its fields are empty. Returns
// what was typed and what is wrong with it instead when they are not valid.
export async function saveHearingHours(
  userId: string,
  form: FormData,
): Promise<RejectedHours | undefined> {
  const values = parseHoursForm(form);
  const result = validateHours(values);
  if (!result.success) return { values, errors: result.errors };
  await setHearingHours(getDb(), userId, result.hours);
  return undefined;
}

// Deletes one of the judge's Sitzungstage. Not found when the judge has none with this id.
export async function removeSitzungstag(userId: string, id: string): Promise<void> {
  if (!(await deleteSitzungstag(getDb(), userId, id))) throw notFound();
}

import { getResponseWorkingDays, setResponseWorkingDays } from "~/adapters/users/richter.server";
import { parseResponseWorkingDays } from "~/core/domain/response-deadline";
import { getDb } from "~/database/database";
import { logAudit } from "~/lib/infra/logging";

import { RESPONSE_FIELD } from "./response-working-days";

export type RejectedWorkingDays = { value: string; problem: string };

// Stores the number of working days until the Rückmeldedatum and records a change, or returns what
// was typed and what is wrong with it. With `keepWhenEmpty`, an empty field keeps the saved number.
export async function saveResponseWorkingDays(
  userId: string,
  formData: FormData,
  { keepWhenEmpty = false }: { keepWhenEmpty?: boolean } = {},
): Promise<RejectedWorkingDays | undefined> {
  const entry = formData.get(RESPONSE_FIELD);
  const value = typeof entry === "string" ? entry : "";
  if (keepWhenEmpty && value.trim() === "") return undefined;
  const parsed = parseResponseWorkingDays(value);
  if (parsed.problem !== undefined) return { value, problem: parsed.problem };
  const db = getDb();
  const before = await getResponseWorkingDays(db, userId);
  await setResponseWorkingDays(db, userId, parsed.days);
  if (parsed.days !== before) {
    logAudit("response-working-days.changed", {
      actorId: userId,
      previous: before,
      days: parsed.days,
    });
  }
  return undefined;
}

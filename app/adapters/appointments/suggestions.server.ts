import type { Kysely } from "kysely";

import type { Availability } from "../../core/domain/availability.ts";
import { confirmedWindow, rowToRange, type TimeRange } from "../../core/domain/time/time-range.ts";
import type { Database } from "../../database/types.ts";
import { readAvailabilities } from "./availability.server.ts";

// The times of the slots the judge deleted from the draft.
export async function listRejectedSlots(
  db: Kysely<Database>,
  appointmentId: string,
): Promise<TimeRange[]> {
  const rows = await db
    .selectFrom("draft_rejected_slot")
    .select(["start_time", "end_time"])
    .where("appointment_id", "=", appointmentId)
    .orderBy("start_time")
    .execute();
  return rows.map(rowToRange);
}

export type Commitments = {
  // The chosen windows of the judge's confirmed appointments that have not ended yet.
  confirmed: TimeRange[];
  // The slots of the judge's open Terminumfragen with the answers so far, one entry per survey.
  open: Availability[];
};

// What the judge has promised or offered in published Terminumfragen. Drafts offer nothing yet.
export async function readCommitments(
  db: Kysely<Database>,
  userId: string,
  now: Date,
): Promise<Commitments> {
  const appointments = await db
    .selectFrom("appointment")
    .select(["id", "status", "confirmed_start_time", "confirmed_end_time"])
    .where("user_id", "=", userId)
    .where("status", "in", ["open", "confirmed"])
    .execute();

  const confirmed = appointments
    .filter(({ status }) => status === "confirmed")
    .map(confirmedWindow)
    .filter((window): window is TimeRange => window !== null && window.end > now);
  const openIds = appointments.filter(({ status }) => status === "open").map(({ id }) => id);
  const open = [...(await readAvailabilities(db, openIds)).values()];
  return { confirmed, open };
}

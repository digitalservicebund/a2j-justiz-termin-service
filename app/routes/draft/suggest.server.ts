import type { Kysely } from "kysely";

import { addDraftSlot, type Appointment } from "~/adapters/appointments/appointments.server";
import { listParticipants } from "~/adapters/appointments/participants.server";
import { listRejectedSlots, readCommitments } from "~/adapters/appointments/suggestions.server";
import { listSitzungstage } from "~/adapters/users/sitzungstage.server";
import type { Availability } from "~/core/domain/availability";
import {
  FALLBACK_HOURS,
  firstSuggestionCount,
  suggestSlots,
  type DayRange,
  type OpenOffer,
} from "~/core/domain/slot-suggestions";
import { toWallClock, wallClockToInstant } from "~/core/domain/time/berlin.server";
import type { TimeRange } from "~/core/domain/time/time-range";
import { berlinDay } from "~/core/domain/time/time-zone";
import type { Database } from "~/database/types";

import { MAX_SLOTS } from "./schema";

const DAY_MINUTES = 24 * 60;

// The Berlin days a range covers, with the wall-clock times on each. A range that ends at midnight
// does not reach into the next day.
export function toDayRanges({ start, end }: TimeRange): DayRange[] {
  const from = toWallClock(start);
  const to = toWallClock(end);
  const first = Date.UTC(from.year, from.month - 1, from.day);
  const last = Date.UTC(to.year, to.month - 1, to.day);
  const ranges: DayRange[] = [];
  for (let day = first; day <= last; day += DAY_MINUTES * 60_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    const rangeStart = day === first ? from.hour * 60 + from.minute : 0;
    const rangeEnd = day === last ? to.hour * 60 + to.minute : DAY_MINUTES;
    if (rangeEnd > rangeStart) ranges.push({ date, start: rangeStart, end: rangeEnd });
  }
  return ranges;
}

// Suggestions lie on weekdays within one day, where the clock change never happens.
export function toTimeRange({ date, start, end }: DayRange): TimeRange {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const instant = (time: number) =>
    wallClockToInstant({ year, month, day, hour: Math.floor(time / 60), minute: time % 60 });
  return { start: instant(start), end: instant(end) };
}

// The slots of other open Terminumfragen that may still become an appointment, each with the
// chance that it does. A slot that the answers ruled out offers nothing any more; only what is left
// of the others counts.
export function openOffers(surveys: readonly Availability[]): OpenOffer[] {
  return surveys.flatMap(({ slots }) => {
    const live = slots.filter(({ remaining }) => remaining.length > 0);
    return live.flatMap(({ remaining }) =>
      remaining.flatMap(toDayRanges).map((range) => ({ ...range, weight: 1 / live.length })),
    );
  });
}

// Which slots to suggest: the first batch of a draft, or one more.
type Batch = "first" | "one";

// Adds suggested slots to the draft and returns them, sorted by start. The first batch only goes
// into a draft that has neither slots nor deleted ones, so a judge who deleted every slot is not
// given new ones unasked. Adds nothing to a draft without a minimum duration or one that has as
// many slots as it may.
async function addSuggestedSlots(
  db: Kysely<Database>,
  userId: string,
  draft: Appointment,
  batch: Batch,
  now: Date,
): Promise<TimeRange[]> {
  const minDurationMinutes = draft.minDurationMinutes ?? null;
  const room = MAX_SLOTS - draft.slots.length;
  if (minDurationMinutes === null || room <= 0) return [];
  if (batch === "first" && draft.slots.length > 0) return [];

  const [sitzungstage, participants, rejected, commitments] = await Promise.all([
    listSitzungstage(db, userId),
    listParticipants(db, userId, draft.id),
    listRejectedSlots(db, draft.id),
    readCommitments(db, userId, now),
  ]);
  if (batch === "first" && rejected.length > 0) return [];

  const count = batch === "first" ? firstSuggestionCount(participants.length) : 1;
  const suggested = suggestSlots(
    {
      today: berlinDay(now),
      courtCode: draft.courtCode ?? null,
      minDurationMinutes,
      // Without an e-mail address, a guest is invited through the ERV or by link.
      slowInvitations: participants.some(({ email }) => !email),
      hours: sitzungstage.length > 0 ? sitzungstage : FALLBACK_HOURS,
      existing: draft.slots.flatMap(toDayRanges),
      rejected: rejected.flatMap(toDayRanges),
      busy: commitments.confirmed.flatMap(toDayRanges),
      openOffers: openOffers(commitments.open),
    },
    Math.min(count, room),
  ).map(toTimeRange);

  const added: TimeRange[] = [];
  for (const range of suggested) {
    if (await addDraftSlot(db, userId, draft.id, range)) added.push(range);
  }
  return added.sort((a, b) => a.start.getTime() - b.start.getTime());
}

// The first suggestions of a fresh draft, when the judge reaches the time slots.
export const addFirstSuggestions = (
  db: Kysely<Database>,
  userId: string,
  draft: Appointment,
  now: Date = new Date(),
) => addSuggestedSlots(db, userId, draft, "first", now);

// One more suggestion, when the judge asks for it. Undefined when there is none.
export const addOneSuggestion = async (
  db: Kysely<Database>,
  userId: string,
  draft: Appointment,
  now: Date = new Date(),
): Promise<TimeRange | undefined> => (await addSuggestedSlots(db, userId, draft, "one", now))[0];

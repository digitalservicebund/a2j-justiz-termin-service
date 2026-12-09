import {
  isLongEnough,
  remainingFor,
  type AnsweredSlot,
  type RequiredParticipants,
  type SlotWindow,
} from "./availability.ts";
import { isSitzungstag, type SitzungstagEntry } from "./sitzungstag.ts";
import { toWallClock, wallClockToInstant } from "./time/berlin.server.ts";
import { berlinDay } from "./time/time-zone.ts";

// "Zeitfenster überprüfen": the judge narrows what is left of the proposed slots down with filters
// before choosing the Termin. Uses Temporal through berlin.server.ts, so it runs on the server.

// Vormittags ends and Nachmittags starts at 12:00 Berlin time. A lunch break is not considered.
export type TimeOfDayPreference = "any" | "morning" | "afternoon";

export type WindowFilters = {
  // Whose answers narrow the windows (Teilnahmepflicht).
  required: RequiredParticipants;
  timeOfDay: TimeOfDayPreference;
  // Only days that are one of the judge's Sitzungstage. Ignored when the judge has none.
  sitzungstageOnly: boolean;
  // The shortest window to show, and how much time a start has to leave (Mindestdauer).
  minDurationMinutes: number | null;
};

// Everyone counts, any time of day, only Sitzungstage, no Mindestdauer.
export const DEFAULT_FILTERS: WindowFilters = {
  required: "all",
  timeOfDay: "any",
  sitzungstageOnly: true,
  minDurationMinutes: null,
};

const NOON = 12;

// 12:00 Berlin time on the day the instant falls on. Noon is never skipped or repeated.
function noonOn(instant: Date): Date {
  const { year, month, day } = toWallClock(instant);
  return wallClockToInstant({ year, month, day, hour: NOON, minute: 0 });
}

// The part of the window in the time of day, if any is left. A window lies within one day.
function clip(window: SlotWindow, timeOfDay: TimeOfDayPreference): SlotWindow[] {
  if (timeOfDay === "any") return [window];
  const noon = noonOn(window.start).getTime();
  const start = timeOfDay === "afternoon" ? Math.max(window.start.getTime(), noon) : window.start;
  const end = timeOfDay === "morning" ? Math.min(window.end.getTime(), noon) : window.end;
  const clipped = { slotId: window.slotId, start: new Date(start), end: new Date(end) };
  return clipped.end > clipped.start ? [clipped] : [];
}

// The longer of the Mindestdauer of the filter and of the Terminanfrage, or null without either.
export function effectiveMinDuration(
  filters: Pick<WindowFilters, "minDurationMinutes">,
  appointmentMinDurationMinutes: number | null,
): number | null {
  const longest = Math.max(filters.minDurationMinutes ?? 0, appointmentMinDurationMinutes ?? 0);
  return longest > 0 ? longest : null;
}

// The rows of "Zeitfenster überprüfen": the times in which every required participant who answered
// has time, on Sitzungstage if asked, cut to the time of day, and at least as long as the
// Mindestdauer. Sorted by start.
export function reviewWindows(
  slots: AnsweredSlot[],
  filters: WindowFilters,
  {
    sitzungstage,
    minDurationMinutes,
  }: { sitzungstage: readonly SitzungstagEntry[]; minDurationMinutes: number | null },
): SlotWindow[] {
  const onSitzungstage = filters.sitzungstageOnly && sitzungstage.length > 0;
  const longest = effectiveMinDuration(filters, minDurationMinutes);
  return remainingFor(slots, filters.required, minDurationMinutes)
    .filter((window) => !onSitzungstage || isSitzungstag(berlinDay(window.start), sitzungstage))
    .flatMap((window) => clip(window, filters.timeOfDay))
    .filter((window) => isLongEnough(window, longest));
}

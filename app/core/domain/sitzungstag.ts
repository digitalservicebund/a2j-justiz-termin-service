import { isoWeekdayOf } from "./time/response-deadline.ts";
import type { TimeOfDay } from "./time/time-of-day.ts";

// When a judge holds hearings:
//
// - Verhandlungszeiten: the judge's general hearing hours, from start to end, in Berlin wall-clock
//   time. Optional.
// - Sitzungstage: the weekdays, Monday to Friday, on which the judge holds hearings, at most one
//   entry per weekday. Each can have "Abweichende Verhandlungszeiten" that replace the general ones
//   on that weekday.
//
// The switch between summer and winter time happens on a Sunday night, so it never skips or
// repeats a time on a Sitzungstag.

// ISO weekdays, Monday (1) to Friday (5).
export const WEEKDAYS = [1, 2, 3, 4, 5] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const isWeekday = (value: number): value is Weekday =>
  (WEEKDAYS as readonly number[]).includes(value);

// Hearing hours on a day, from start to end. The end is after the start.
export type HearingHours = { start: TimeOfDay; end: TimeOfDay };

// A Sitzungstag as the judge enters it: the weekday and, if they differ from the general ones,
// its own hearing hours.
export type SitzungstagEntry = { weekday: Weekday; hours: HearingHours | null };
export type Sitzungstag = SitzungstagEntry & { id: string };

// Everything the app knows about when a judge holds hearings.
export type HearingSchedule = {
  hours: HearingHours | null;
  sitzungstage: readonly SitzungstagEntry[];
};

// By weekday.
export const compareSitzungstage = (a: SitzungstagEntry, b: SitzungstagEntry) =>
  a.weekday - b.weekday;

// The other entry on the same weekday, if there is one. A judge has at most one per weekday.
export function findSameWeekday<T extends SitzungstagEntry>(
  candidate: SitzungstagEntry,
  others: readonly T[],
): T | undefined {
  return others.find((other) => other.weekday === candidate.weekday);
}

// The Sitzungstag on the weekday of a Berlin calendar day "YYYY-MM-DD", if the judge has one.
const sitzungstagOn = (day: string, sitzungstage: readonly SitzungstagEntry[]) => {
  const weekday = isoWeekdayOf(day);
  return sitzungstage.find((entry) => entry.weekday === weekday);
};

// Whether a Berlin calendar day "YYYY-MM-DD" falls on one of the judge's Sitzungstage. Without
// any Sitzungstage no day is one.
export const isSitzungstag = (day: string, sitzungstage: readonly SitzungstagEntry[]): boolean =>
  sitzungstagOn(day, sitzungstage) !== undefined;

// The judge's hearing hours on a Berlin calendar day "YYYY-MM-DD": the Abweichende
// Verhandlungszeiten of the Sitzungstag on that weekday, else the general Verhandlungszeiten, else
// none. The general ones count on every day, also on days that are not a Sitzungstag.
export function hearingHoursOn(day: string, schedule: HearingSchedule): HearingHours | null {
  return sitzungstagOn(day, schedule.sitzungstage)?.hours ?? schedule.hours;
}

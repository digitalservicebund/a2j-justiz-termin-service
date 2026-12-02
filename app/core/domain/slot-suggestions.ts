import { holidayAt } from "./court/holidays.server.ts";
import { isWeekday, WEEKDAYS, type SitzungstagTimes } from "./sitzungstag.ts";
import type { TimeOfDay } from "./time/time-of-day.ts";

// Suggests Zeitfenster for a draft, one at a time. Everything here is Berlin wall-clock time on
// calendar days ("YYYY-MM-DD"), so it needs no time zone: the caller converts instants.
//
// How the next suggestion is picked:
// 1. Days: from LEAD_WORKING_DAYS working days after today (SLOW_LEAD_WORKING_DAYS when a guest
//    can only be invited through the ERV or by link, which takes longer), for HORIZON_WEEKS weeks.
//    Only when that finds nothing, it looks EXTENDED_HORIZON_WEEKS weeks ahead.
//    Public holidays at the court are left out and are no working days, see isSuggestibleDay().
// 2. Hours: the judge's Sitzungstage on these days, or FALLBACK_HOURS without any.
// 3. Hard limits: the judge's confirmed appointments, the slots the draft already has and the
//    slots the judge deleted from it are taken out of the hours. What is left are free blocks.
// 4. Candidates: a window of windowLength() at the start and one at the end of every free block,
//    on a quarter-hour grid. A block shorter than that gives one window as long as the block, if
//    that is at least the minimum duration.
// 5. Soft limits: a slot of another open Terminumfrage that is not ruled out yet may still become
//    the judge's appointment, with a chance of 1/N for a survey with N such slots. A candidate
//    adds that chance for every one it overlaps. More than MAX_OPEN_OVERLAPS of them rule it out.
// 6. The best candidate has the lowest such score, then lies in a calendar week with the fewest
//    slots of the draft, then on the weekday with the fewest, then in the half of the day (morning
//    or afternoon) with fewer, then is the earliest.

export type DayRange = { date: string; start: TimeOfDay; end: TimeOfDay };

// A slot of another open Terminumfrage. `weight` is the chance it becomes the appointment.
export type OpenOffer = DayRange & { weight: number };

export const LEAD_WORKING_DAYS = 10;
export const SLOW_LEAD_WORKING_DAYS = 15;
export const HORIZON_WEEKS = 8;
export const EXTENDED_HORIZON_WEEKS = 12;
export const MAX_OPEN_OVERLAPS = 2;
const MIN_WINDOW_MINUTES = 60;
const GRID_MINUTES = 15;
// A window that starts before 13:00 lies in the morning.
const AFTERNOON = 13 * 60;

// Monday to Friday, 9:00 to 18:00, for a judge without Sitzungstage.
export const FALLBACK_HOURS: readonly SitzungstagTimes[] = WEEKDAYS.map((weekday) => ({
  weekday,
  start: 9 * 60,
  end: 18 * 60,
}));

// The first suggestions of a draft: four, and one more for every three guests, at most eight.
export const firstSuggestionCount = (participants: number) =>
  Math.min(8, 4 + Math.floor(participants / 3));

// Twice the minimum duration, so guests have room to say when in it they can, but at least an
// hour.
export const windowLength = (minDurationMinutes: number) =>
  Math.max(2 * minDurationMinutes, MIN_WINDOW_MINUTES);

export type SuggestionContext = {
  // The Berlin day of now.
  today: string;
  // The court of the draft, whose public holidays get no suggestions. Without a court, only the
  // nationwide holidays count.
  courtCode: string | null;
  minDurationMinutes: number;
  // Some guest can only be invited through the ERV or by link.
  slowInvitations: boolean;
  // The Sitzungstage, or FALLBACK_HOURS.
  hours: readonly SitzungstagTimes[];
  // The slots of the draft.
  existing: readonly DayRange[];
  // The slots the judge deleted from the draft.
  rejected: readonly DayRange[];
  // The judge's confirmed appointments.
  busy: readonly DayRange[];
  openOffers: readonly OpenOffer[];
};

// Whether a Berlin day "YYYY-MM-DD" may get suggestions at the court: not on a public holiday there.
// A day that is only possibly a holiday, because it holds in some places of the Land and the data
// does not say whether the court sits in one of them, may: the draft warns about it, and the judge
// decides. The same days count as working days for the lead time.
export const isSuggestibleDay = (courtCode: string | null, date: string): boolean =>
  holidayAt(courtCode, date)?.certain !== true;

const DAY_MS = 24 * 60 * 60 * 1000;

// Days since 1970-01-01, so days can be counted without a time zone.
function dayNumber(date: string): number {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

const dateOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

// ISO weekday, Monday (1) to Sunday (7).
const weekdayOf = (day: number) => ((new Date(day * DAY_MS).getUTCDay() + 6) % 7) + 1;

// The Monday of the week, which names the calendar week.
const weekOf = (day: number) => day - (weekdayOf(day) - 1);

// Monday to Friday, except the public holidays at the court.
const isWorkingDay = (courtCode: string | null, day: number) =>
  weekdayOf(day) <= 5 && isSuggestibleDay(courtCode, dateOf(day));

// The day that lies the given number of working days at the court after today.
function addWorkingDays(today: string, count: number, courtCode: string | null): number {
  let day = dayNumber(today);
  for (let left = count; left > 0;) {
    day += 1;
    if (isWorkingDay(courtCode, day)) left -= 1;
  }
  return day;
}

const overlaps = (a: DayRange, b: DayRange) =>
  a.date === b.date && a.start < b.end && b.start < a.end;

type Block = { start: TimeOfDay; end: TimeOfDay };

// What is left of the block once the taken ranges are cut out. Ranges that only touch it stay.
function subtract(block: Block, taken: readonly Block[]): Block[] {
  let free = [block];
  for (const cut of taken) {
    free = free.flatMap((part) => {
      if (cut.end <= part.start || part.end <= cut.start) return [part];
      return [
        { start: part.start, end: cut.start },
        { start: cut.end, end: part.end },
      ].filter((rest) => rest.end > rest.start);
    });
  }
  return free;
}

const roundUp = (time: TimeOfDay) => Math.ceil(time / GRID_MINUTES) * GRID_MINUTES;
const roundDown = (time: TimeOfDay) => Math.floor(time / GRID_MINUTES) * GRID_MINUTES;

// A window at the start and one at the end of the free block.
function windowsIn(block: Block, length: number, minimum: number): Block[] {
  const start = roundUp(block.start);
  const end = roundDown(block.end);
  const size = Math.min(length, end - start);
  if (size < minimum) return [];
  const early = { start, end: start + size };
  const late = { start: end - size, end };
  return early.start === late.start ? [early] : [early, late];
}

const isMorning = (range: DayRange) => range.start < AFTERNOON;

// Smaller is better, compared entry by entry.
function rank(candidate: DayRange, conflict: number, existing: readonly DayRange[]): number[] {
  const day = dayNumber(candidate.date);
  const days = existing.map((slot) => dayNumber(slot.date));
  const sameWeek = days.filter((other) => weekOf(other) === weekOf(day)).length;
  const sameWeekday = days.filter((other) => weekdayOf(other) === weekdayOf(day)).length;
  const sameHalf = existing.filter((slot) => isMorning(slot) === isMorning(candidate)).length;
  const otherHalf = existing.length - sameHalf;
  return [conflict, sameWeek, sameWeekday, sameHalf > otherHalf ? 1 : 0, day, candidate.start];
}

function compareRanks(a: number[], b: number[]): number {
  for (let index = 0; index < a.length; index += 1) {
    const difference = a[index]! - b[index]!;
    if (difference !== 0) return difference;
  }
  return 0;
}

function bestWithin(context: SuggestionContext, weeks: number): DayRange | undefined {
  const { minDurationMinutes, existing, rejected, busy, openOffers } = context;
  const first = addWorkingDays(
    context.today,
    context.slowInvitations ? SLOW_LEAD_WORKING_DAYS : LEAD_WORKING_DAYS,
    context.courtCode,
  );
  const length = windowLength(minDurationMinutes);
  const taken = [...existing, ...rejected, ...busy];

  let best: { range: DayRange; rank: number[] } | undefined;
  for (let day = first; day < first + weeks * 7; day += 1) {
    const weekday = weekdayOf(day);
    if (!isWeekday(weekday)) continue;
    const date = dateOf(day);
    if (!isSuggestibleDay(context.courtCode, date)) continue;
    const takenToday = taken.filter((range) => range.date === date);
    for (const hours of context.hours.filter((block) => block.weekday === weekday)) {
      for (const free of subtract(hours, takenToday)) {
        for (const window of windowsIn(free, length, minDurationMinutes)) {
          const range = { date, ...window };
          const conflicts = openOffers.filter((offer) => overlaps(offer, range));
          if (conflicts.length > MAX_OPEN_OVERLAPS) continue;
          const score = conflicts.reduce((sum, offer) => sum + offer.weight, 0);
          const candidate = { range, rank: rank(range, score, existing) };
          if (!best || compareRanks(candidate.rank, best.rank) < 0) best = candidate;
        }
      }
    }
  }
  return best?.range;
}

// The best next slot for the draft, or undefined when there is none.
export function suggestNextSlot(context: SuggestionContext): DayRange | undefined {
  return bestWithin(context, HORIZON_WEEKS) ?? bestWithin(context, EXTENDED_HORIZON_WEEKS);
}

// Up to `count` slots, each picked as if the ones before were already in the draft.
export function suggestSlots(context: SuggestionContext, count: number): DayRange[] {
  const suggested: DayRange[] = [];
  for (let index = 0; index < count; index += 1) {
    const next = suggestNextSlot({ ...context, existing: [...context.existing, ...suggested] });
    if (!next) break;
    suggested.push(next);
  }
  return suggested;
}

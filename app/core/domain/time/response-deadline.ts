import { berlinDay } from "./time-zone.ts";

// The Rückmeldedatum of a Terminanfrage: the last Berlin day on which the guests are asked to give
// their availability. It is a calendar day "YYYY-MM-DD" and ends at 23:59 Berlin time on that
// day, so it counts as reached from 00:00 Berlin time on the next day.
//
// The day arithmetic below works on calendar days in UTC, where every day has 24 hours. The clock
// change in Berlin cannot move a day.

const toDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date));
};

const toDay = (date: Date) => date.toISOString().slice(0, 10);

// The calendar day after "YYYY-MM-DD".
export function nextDay(day: string): string {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + 1);
  return toDay(date);
}

// The ISO weekday of "YYYY-MM-DD": 1 for Monday to 7 for Sunday.
export function isoWeekdayOf(day: string): number {
  return toDate(day).getUTCDay() || 7;
}

// Saturday or Sunday.
export const isWeekend = (day: string): boolean => isoWeekdayOf(day) >= 6;

// The day `count` working days after `day`. Working days are Monday to Friday, except the days
// `isHoliday` names. With 0 it is `day` itself, whatever day that is.
export function addWorkingDays(
  day: string,
  count: number,
  isHoliday: (day: string) => boolean,
): string {
  let result = day;
  let left = count;
  while (left > 0) {
    result = nextDay(result);
    if (!isWeekend(result) && !isHoliday(result)) left -= 1;
  }
  return result;
}

// Whether the deadline is over at `now`: from 00:00 Berlin time on the day after it.
export function isResponseDeadlineReached(deadline: string, now: Date): boolean {
  return berlinDay(now) > deadline;
}

// Whether something on the Berlin day "YYYY-MM-DD" starts before the deadline ends, so that it may
// come before every guest answered. A day up to the deadline day itself does.
export const dayBeforeDeadlineEnds = (day: string, deadline: string): boolean => day <= deadline;

// Whether a time slot starts before the deadline ends.
export const startsBeforeDeadlineEnds = (start: Date, deadline: string): boolean =>
  dayBeforeDeadlineEnds(berlinDay(start), deadline);

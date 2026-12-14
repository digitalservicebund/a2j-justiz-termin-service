import { berlinDay, berlinHour } from "./time-zone.ts";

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

// The calendar day before "YYYY-MM-DD".
export function previousDay(day: string): string {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() - 1);
  return toDay(date);
}

// The ISO weekday of "YYYY-MM-DD": 1 for Monday to 7 for Sunday.
export function isoWeekdayOf(day: string): number {
  return toDate(day).getUTCDay() || 7;
}

// Saturday or Sunday.
export const isWeekend = (day: string): boolean => isoWeekdayOf(day) >= 6;

// The `count`th working day from `day` on, counting `day` itself if it is a working day. Working
// days (Arbeitstage) are Monday to Friday, except the days `isHoliday` names. So 1 is `day` itself
// on a working day and the next working day otherwise; 3 from Tuesday the 8th is Thursday the 10th.
// `count` is at least 1: there is no 0th working day.
export function nthWorkingDay(
  day: string,
  count: number,
  isHoliday: (day: string) => boolean,
): string {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`The count of working days must be a whole number from 1, got ${count}`);
  }
  const isWorkingDay = (candidate: string) => !isWeekend(candidate) && !isHoliday(candidate);
  let result = day;
  let left = isWorkingDay(day) ? count - 1 : count;
  while (left > 0) {
    result = nextDay(result);
    if (isWorkingDay(result)) left -= 1;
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

// From this Berlin hour on, the mails about the deadline go out: early, so that guests who work
// at night still have most of the deadline day to answer, but not right at midnight.
const DEADLINE_MAIL_HOUR = 1;

// Which Terminanfragen are due a mail about their deadline at `now`, by their Rückmeldedatum: the
// guests are reminded on the deadline day itself, the judge is told on the day after it. Both from
// DEADLINE_MAIL_HOUR on, and nothing before.
export function deadlineMailDays(now: Date): { remind: string; notify: string } | null {
  if (berlinHour(now) < DEADLINE_MAIL_HOUR) return null;
  const today = berlinDay(now);
  return { remind: today, notify: previousDay(today) };
}

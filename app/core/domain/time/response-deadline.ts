import { berlinDay } from "./time-zone.ts";

// The Rückmeldedatum of a Terminanfrage: the last Berlin day on which the guests are asked to give
// their availability. It is a calendar day and ends at 23:59 Berlin time on that day, so it counts
// as reached from 00:00 Berlin time on the next day.

// Saturday or Sunday.
export const isWeekend = (day: Temporal.PlainDate): boolean => day.dayOfWeek >= 6;

// The `count`th working day from `day` on, counting `day` itself if it is a working day. Working
// days (Arbeitstage) are Monday to Friday, except the days `isHoliday` names. So 1 is `day` itself
// on a working day and the next working day otherwise; 3 from Tuesday the 8th is Thursday the 10th.
// `count` is at least 1: there is no 0th working day.
export function nthWorkingDay(
  day: Temporal.PlainDate,
  count: number,
  isHoliday: (day: Temporal.PlainDate) => boolean,
): Temporal.PlainDate {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`The count of working days must be a whole number from 1, got ${count}`);
  }
  const isWorkingDay = (candidate: Temporal.PlainDate) =>
    !isWeekend(candidate) && !isHoliday(candidate);
  let result = day;
  let left = isWorkingDay(day) ? count - 1 : count;
  while (left > 0) {
    result = result.add({ days: 1 });
    if (isWorkingDay(result)) left -= 1;
  }
  return result;
}

// Whether the deadline is over at `now`: from 00:00 Berlin time on the day after it.
export function isResponseDeadlineReached(
  deadline: Temporal.PlainDate,
  now: Temporal.Instant,
): boolean {
  return Temporal.PlainDate.compare(berlinDay(now), deadline) > 0;
}

// Whether something on a Berlin day starts before the deadline ends, so that it may come before
// every guest answered. A day up to the deadline day itself does.
export const dayBeforeDeadlineEnds = (
  day: Temporal.PlainDate,
  deadline: Temporal.PlainDate,
): boolean => Temporal.PlainDate.compare(day, deadline) <= 0;

// Whether a time slot starts before the deadline ends.
export const startsBeforeDeadlineEnds = (
  start: Temporal.Instant,
  deadline: Temporal.PlainDate,
): boolean => dayBeforeDeadlineEnds(berlinDay(start), deadline);

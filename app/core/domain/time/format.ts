import { toSqlTime, type TimeOfDay } from "./time-of-day.ts";
import type { TimeRange } from "./time-range.ts";
import { berlinDay, TIME_ZONE } from "./time-zone.ts";

// Everything shown to people is formatted here, in German and Berlin time. These use Intl only, so
// they also work in the browser.

const intl = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: TIME_ZONE, ...options });

const dayLong = intl({ day: "numeric", month: "long", year: "numeric" });
const dayWithWeekdayLong = intl({
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const dayWithWeekdayNumeric = intl({
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const time = intl({ hour: "2-digit", minute: "2-digit" });
const weekday = intl({ weekday: "long" });
const synchronizedAt = intl({
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZoneName: "short",
});

// A calendar date has no time zone. It is formatted as UTC so that no offset can move it to
// another day.
const calendarDate = new Intl.DateTimeFormat("de-DE", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const calendarDateWithoutWeekday = new Intl.DateTimeFormat("de-DE", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const weekdayOfCalendarDate = new Intl.DateTimeFormat("de-DE", {
  weekday: "long",
  timeZone: "UTC",
});

// "Montag" for 1 to "Sonntag" for 7, the ISO numbering. 1 January 2024 was a Monday.
export const formatIsoWeekday = (isoWeekday: number) =>
  weekdayOfCalendarDate.format(new Date(Date.UTC(2024, 0, isoWeekday)));

// "09:00" for a time without a date.
export const formatTimeOfDay = (time: TimeOfDay) => toSqlTime(time);

// "17. September 2026". Only where the weekday is shown separately, right next to the date.
export const formatDayWithoutWeekday = (instant: Date) => dayLong.format(instant);

// "Donnerstag, 17. September 2026"
export const formatDayWithWeekday = (instant: Date) => dayWithWeekdayLong.format(instant);

// "Donnerstag"
export const formatWeekday = (instant: Date) => weekday.format(instant);

// "09:00"
export const formatTime = (instant: Date) => time.format(instant);

// "Donnerstag, 17. September 2026 um 09:00"
export const formatInstant = (instant: Date) =>
  `${dayWithWeekdayLong.format(instant)} um ${time.format(instant)}`;

// "Donnerstag, 17. September 2026" for a date that is not tied to an instant, such as one typed into a form.
export const formatCalendarDate = (year: number, month: number, day: number) =>
  calendarDate.format(new Date(Date.UTC(year, month - 1, day)));

const calendarDayToDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date));
};

// "25. Dezember 2026" for a Berlin day "2026-12-25". Only where the weekday is not needed or is
// named separately.
export const formatCalendarDay = (day: string) =>
  calendarDateWithoutWeekday.format(calendarDayToDate(day));

// "Freitag" for a Berlin day "2026-12-25".
export const formatWeekdayOfCalendarDay = (day: string) =>
  weekdayOfCalendarDate.format(calendarDayToDate(day));

// "Montag, 30. November 2026" for a Rückmeldedatum "2026-11-30", where the day alone is meant, such
// as the preview line of the reminder on that day.
export function formatResponseDeadlineDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return formatCalendarDate(year, month, date);
}

// "Montag, 30. November 2026, 23:59 Uhr" for a Rückmeldedatum "2026-11-30". The deadline ends with
// the day, and the time says so, so nobody reads it as the start of the day.
export function formatResponseDeadline(day: string): string {
  return `${formatResponseDeadlineDay(day)}, 23:59 Uhr`;
}

// Calendar days "YYYY-MM-DD" from start to end, both included, the way people write them:
// "19. Februar 2027" for a single day, "1. bis 7. Februar 2027" within a month,
// "27. Januar bis 3. Februar 2027" within a year, else "22. Dezember 2026 bis 10. Januar 2027".
export function formatDaySpan(start: string, end: string): string {
  const [from, to] = [calendarDayToDate(start), calendarDayToDate(end)];
  const last = calendarDateWithoutWeekday.format(to);
  if (start === end) return last;
  const sameYear = from.getUTCFullYear() === to.getUTCFullYear();
  const sameMonth = sameYear && from.getUTCMonth() === to.getUTCMonth();
  const first = sameMonth
    ? `${from.getUTCDate()}.`
    : sameYear
      ? calendarDateWithoutWeekday.format(from).replace(/ \d{4}$/, "")
      : calendarDateWithoutWeekday.format(from);
  return `${first} bis ${last}`;
}

// "Dienstags" for 2: what happens on every such weekday.
export const formatIsoWeekdays = (isoWeekday: number) => `${formatIsoWeekday(isoWeekday)}s`;

// "17. September 2026 um 09:00:00 MESZ"
export const formatSynchronizedAt = (instant: Date) => synchronizedAt.format(instant);

const endsOnAnotherDay = ({ start, end }: TimeRange) => berlinDay(start) !== berlinDay(end);

// "Donnerstag, 17. September 2026 von 15:30 bis 18:00". The end gets its own day when it falls on a later one.
export function formatRangeLong(range: TimeRange): string {
  const end = endsOnAnotherDay(range)
    ? `${formatDayWithWeekday(range.end)}, ${formatTime(range.end)}`
    : formatTime(range.end);
  return `${formatDayWithWeekday(range.start)} von ${formatTime(range.start)} bis ${end}`;
}

// "Donnerstag, 17.09.2026, 15:30 bis 18:00 Uhr"
export function formatRange(range: TimeRange): string {
  const end = endsOnAnotherDay(range)
    ? `${dayWithWeekdayNumeric.format(range.end)}, ${time.format(range.end)}`
    : time.format(range.end);
  return `${dayWithWeekdayNumeric.format(range.start)}, ${time.format(range.start)} bis ${end} Uhr`;
}

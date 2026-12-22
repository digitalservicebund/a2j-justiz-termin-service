import { toHoursAndMinutes } from "./time-of-day.ts";
import type { TimeRange } from "./time-range.ts";
import { berlinDay, inBerlin, TIME_ZONE } from "./time-zone.ts";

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
const monthLong = intl({ month: "long" });
const monthWithYear = intl({ month: "long", year: "numeric" });
const dateNumeric = intl({ day: "2-digit", month: "2-digit", year: "numeric" });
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

// "Dezember 2026"
export const formatMonth = (month: Temporal.PlainYearMonth) =>
  monthWithYear.format(month.toPlainDate({ day: 1 }));

// "Mai bis Dezember 2027", or "August 2027 bis März 2028" across the turn of a year, or "2028".
export function formatMonthSpan(first: Temporal.PlainYearMonth, last: Temporal.PlainYearMonth) {
  if (first.equals(last)) return formatMonth(first);
  // A whole year is just its number, "2028".
  if (first.year === last.year && first.month === 1 && last.month === 12) return String(first.year);
  const from =
    first.year === last.year ? monthLong.format(first.toPlainDate({ day: 1 })) : formatMonth(first);
  return `${from} bis ${formatMonth(last)}`;
}

// "Montag" for 1 to "Sonntag" for 7, the ISO numbering. 1 January 2024 was a Monday.
export const formatIsoWeekday = (isoWeekday: number) =>
  weekday.format(Temporal.PlainDate.from({ year: 2024, month: 1, day: isoWeekday }));

// "09:00" for a time without a date.
export const formatTimeOfDay = (time: Temporal.PlainTime) => toHoursAndMinutes(time);

// "17. September 2026". Only where the weekday is shown separately, right next to the date.
export const formatDayWithoutWeekday = (instant: Temporal.Instant) => dayLong.format(instant);

// "Donnerstag, 17. September 2026"
export const formatDayWithWeekday = (instant: Temporal.Instant) =>
  dayWithWeekdayLong.format(instant);

// "Donnerstag"
export const formatWeekday = (instant: Temporal.Instant) => weekday.format(instant);

// "09:00"
export const formatTime = (instant: Temporal.Instant) => time.format(instant);

// "Donnerstag, 17. September 2026 um 09:00"
export const formatInstant = (instant: Temporal.Instant) =>
  `${dayWithWeekdayLong.format(instant)} um ${time.format(instant)}`;

// "Donnerstag, 17. September 2026" for a calendar day, such as one typed into a form or a
// Rückmeldedatum.
export const formatCalendarDate = (day: Temporal.PlainDate) => dayWithWeekdayLong.format(day);

// "17. September 2026, Donnerstag": the date of a time slot, with the weekday at the end.
export const formatSlotDate = (day: Temporal.PlainDate) =>
  `${dayLong.format(day)}, ${weekday.format(day)}`;

// "25. Dezember 2026". Only where the weekday is not needed or is named separately.
export const formatCalendarDay = (day: Temporal.PlainDate) => dayLong.format(day);

// "Freitag" for 25 December 2026.
export const formatWeekdayOfCalendarDay = (day: Temporal.PlainDate) => weekday.format(day);

// "Montag, 30. November 2026, 23:59 Uhr" for a Rückmeldedatum on 30 November 2026. The deadline
// ends with the day, and the time says so, so nobody reads it as the start of the day.
export function formatResponseDeadline(day: Temporal.PlainDate): string {
  return `${formatCalendarDate(day)}, 23:59 Uhr`;
}

// Calendar days from start to end, both included, the way people write them:
// "19. Februar 2027" for a single day, "1. bis 7. Februar 2027" within a month,
// "27. Januar bis 3. Februar 2027" within a year, else "22. Dezember 2026 bis 10. Januar 2027".
export function formatDaySpan(start: Temporal.PlainDate, end: Temporal.PlainDate): string {
  const last = dayLong.format(end);
  if (start.equals(end)) return last;
  const sameYear = start.year === end.year;
  const first =
    sameYear && start.month === end.month
      ? `${start.day}.`
      : sameYear
        ? dayLong.format(start).replace(/ \d{4}$/, "")
        : dayLong.format(start);
  return `${first} bis ${last}`;
}

// "Dienstags" for 2: what happens on every such weekday.
export const formatIsoWeekdays = (isoWeekday: number) => `${formatIsoWeekday(isoWeekday)}s`;

// "17. September 2026 um 09:00:00 MESZ"
export const formatSynchronizedAt = (instant: Temporal.Instant) => synchronizedAt.format(instant);

// "17.09.2026, 09:00 Uhr": a moment in a record, such as when a message went out.
export const formatDateTime = (instant: Temporal.Instant) =>
  `${dateNumeric.format(instant)}, ${time.format(instant)} Uhr`;

const two = (value: number) => String(value).padStart(2, "0");

// "2026-09-17-09-00" for a file name: sorts by time, and has no characters a file system rejects.
export function formatFileTimestamp(instant: Temporal.Instant): string {
  const { year, month, day, hour, minute } = inBerlin(instant);
  return `${year}-${two(month)}-${two(day)}-${two(hour)}-${two(minute)}`;
}

const endsOnAnotherDay = ({ start, end }: TimeRange) => !berlinDay(start).equals(berlinDay(end));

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

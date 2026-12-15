import { parseTimeOfDay, toHoursAndMinutes } from "./time-of-day.ts";

// The values of the browser's own date and time inputs, <input type="date"> and
// <input type="time">, turned into the separate parts the forms validate, and back. They are
// Berlin wall-clock values without an offset, like the parts.

export type TimeParts = { hour: string; minute: string };
export type DateParts = { day: string; month: string; year: string };

// A time input sends "09:30", or "09:30:00" with a smaller step. A browser without a time picker
// shows a text field instead, so a single-digit hour is accepted too.
const NATIVE_TIME = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const NATIVE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Anything that is not a time ends up in the hour alone, where validation rejects it like a
// mistyped hour. Empty stays empty.
export function parseNativeTime(value: string): TimeParts {
  const trimmed = value.trim();
  const match = NATIVE_TIME.exec(trimmed);
  return match ? { hour: match[1]!, minute: match[2]! } : { hour: trimmed, minute: "" };
}

// Anything that is not a date ends up in the day alone, where validation rejects it.
export function parseNativeDate(value: string): DateParts {
  const trimmed = value.trim();
  const match = NATIVE_DATE.exec(trimmed);
  return match
    ? { year: match[1]!, month: match[2]!, day: match[3]! }
    : { day: trimmed, month: "", year: "" };
}

// "09:30" for a time input, or empty when the parts are no clock time.
export function toNativeTime({ hour, minute }: TimeParts): string {
  const time = parseTimeOfDay(hour.trim(), minute.trim());
  return time === null ? "" : toHoursAndMinutes(time);
}

// "2026-12-03" for a date input, or empty when the parts cannot be one. The browser itself
// ignores a date that does not exist, such as the 31st of February.
export function toNativeDate({ day, month, year }: DateParts): string {
  const [d, m, y] = [day.trim(), month.trim(), year.trim()];
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^\d{4}$/.test(y)) return "";
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

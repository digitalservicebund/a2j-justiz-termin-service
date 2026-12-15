// A Berlin wall-clock time without a date, such as 09:30. It names no instant until a date is
// added, so it has no offset and holds in summer and winter alike. Seconds are never used.

const toNumber = (value: string) => (/^\d{1,2}$/.test(value) ? Number(value) : null);

// Reads an hour and a minute as typed into a form. Null unless both are numbers of a real clock
// time, 0 to 23 and 0 to 59.
export function parseTimeOfDay(hour: string, minute: string): Temporal.PlainTime | null {
  const h = toNumber(hour);
  const m = toNumber(minute);
  if (h === null || m === null || h > 23 || m > 59) return null;
  return new Temporal.PlainTime(h, m);
}

// "09:30", as format.ts shows it and a native time input takes it.
export const toHoursAndMinutes = (time: Temporal.PlainTime) =>
  time.toString({ smallestUnit: "minute" });

// How many minutes lie from `start` to `end` on the same day. Negative when `end` comes first.
export const minutesBetween = (start: Temporal.PlainTime, end: Temporal.PlainTime) =>
  start.until(end).total("minutes");

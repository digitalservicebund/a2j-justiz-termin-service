// The conversion between Temporal values and what the database client reads and writes. Adapters
// call these right after reading a row and right before writing one, so the rest of the app only
// sees Temporal values. Each passes null through, for nullable columns.

// A `date` column. The pool reads it as the text "YYYY-MM-DD" (see pool.ts).
export function dayFromSql(value: string): Temporal.PlainDate;
export function dayFromSql(value: string | null): Temporal.PlainDate | null;
export function dayFromSql(value: string | null): Temporal.PlainDate | null {
  return value === null ? null : Temporal.PlainDate.from(value);
}

export function dayToSql(day: Temporal.PlainDate): string;
export function dayToSql(day: Temporal.PlainDate | null): string | null;
export function dayToSql(day: Temporal.PlainDate | null): string | null {
  return day === null ? null : day.toString();
}

// A `time` column. Postgres returns it as "09:30:00". Seconds are never stored, so they are
// dropped.
export function timeFromSql(value: string): Temporal.PlainTime;
export function timeFromSql(value: string | null): Temporal.PlainTime | null;
export function timeFromSql(value: string | null): Temporal.PlainTime | null {
  if (value === null) return null;
  return Temporal.PlainTime.from(value).round({ smallestUnit: "minute", roundingMode: "trunc" });
}

// "09:30", as Postgres takes a time column.
export function timeToSql(time: Temporal.PlainTime): string;
export function timeToSql(time: Temporal.PlainTime | null): string | null;
export function timeToSql(time: Temporal.PlainTime | null): string | null {
  return time === null ? null : time.toString({ smallestUnit: "minute" });
}

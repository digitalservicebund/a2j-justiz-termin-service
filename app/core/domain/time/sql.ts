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

// A `timestamptz` column. pg reads it as a Date, and Kysely's types also allow the text Postgres
// sends.
export function instantFromSql(value: Date | string): Temporal.Instant;
export function instantFromSql(value: Date | string | null): Temporal.Instant | null;
export function instantFromSql(value: Date | string | null): Temporal.Instant | null {
  if (value === null) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  return Temporal.Instant.fromEpochMilliseconds(date.getTime());
}

// pg writes a Date to a timestamptz column. Postgres keeps microseconds, a Date milliseconds.
export function instantToSql(instant: Temporal.Instant): Date;
export function instantToSql(instant: Temporal.Instant | null): Date | null;
export function instantToSql(instant: Temporal.Instant | null): Date | null {
  return instant === null ? null : new Date(instant.epochMilliseconds);
}

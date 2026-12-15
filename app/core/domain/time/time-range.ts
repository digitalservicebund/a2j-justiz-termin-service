import { instantFromSql } from "./sql.ts";

export type TimeRange = { start: Temporal.Instant; end: Temporal.Instant };

type TimeColumns = { start_time: Date | string; end_time: Date | string | null };

// end_time is nullable in the schema to leave room for open-ended slots, but the form always sets
// it. A slot without an end is read as having no length.
export function rowToRange({ start_time, end_time }: TimeColumns): TimeRange {
  return { start: instantFromSql(start_time), end: instantFromSql(end_time ?? start_time) };
}

type ConfirmedColumns = {
  confirmed_start_time: Date | string | null;
  confirmed_end_time: Date | string | null;
};

// The window the judge chose within a slot, which may be shorter than the slot. Appointments that
// are not confirmed have none.
export function confirmedWindow({
  confirmed_start_time,
  confirmed_end_time,
}: ConfirmedColumns): TimeRange | null {
  if (confirmed_start_time === null || confirmed_end_time === null) return null;
  return { start: instantFromSql(confirmed_start_time), end: instantFromSql(confirmed_end_time) };
}

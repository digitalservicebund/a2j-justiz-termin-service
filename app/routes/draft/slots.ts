import { formatCalendarDate } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { berlinDay, berlinInstant, inBerlin } from "~/core/domain/time/time-zone";

import type { SlotInput } from "./schema";

// Expects a slot that passed validation, which includes that its times exist in Berlin.
export function slotToRange(slot: SlotInput): TimeRange {
  const date = Temporal.PlainDate.from({
    year: Number(slot.year),
    month: Number(slot.month),
    day: Number(slot.day),
  });
  const at = (hour: string, minute: string) =>
    berlinInstant(date.toPlainDateTime({ hour: Number(hour), minute: Number(minute) }));
  return { start: at(slot.startHour, slot.startMinute), end: at(slot.endHour, slot.endMinute) };
}

const pad = (value: number) => String(value).padStart(2, "0");

export function rangeToSlot({ start, end }: TimeRange): SlotInput {
  const from = inBerlin(start);
  const to = inBerlin(end);
  return {
    day: pad(from.day),
    month: pad(from.month),
    year: String(from.year),
    startHour: pad(from.hour),
    startMinute: pad(from.minute),
    endHour: pad(to.hour),
    endMinute: pad(to.minute),
  };
}

export type SlotDescription = { date: string; time: string };

// "17. September 2026" and "10:00 bis 14:00", as shown in the table of time slots.
export function describeSlot(range: TimeRange): SlotDescription {
  const slot = rangeToSlot(range);
  return {
    date: formatCalendarDate(berlinDay(range.start)),
    time: `${slot.startHour}:${slot.startMinute} bis ${slot.endHour}:${slot.endMinute}`,
  };
}

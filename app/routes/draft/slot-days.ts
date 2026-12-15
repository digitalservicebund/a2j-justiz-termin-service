import type { TimeWindowRow } from "~/components/shared/TimeWindowTable";
import { formatCalendarDate } from "~/core/domain/time/format";
import { dayFromWire } from "~/core/domain/time/wire";

import { isEmptySlot, type SlotInput } from "./schema";

const pad = (value: string) => value.padStart(2, "0");

// The day of a slot, "YYYY-MM-DD".
export const dayKey = (slot: Pick<SlotInput, "year" | "month" | "day">) =>
  `${slot.year}-${pad(slot.month)}-${pad(slot.day)}`;

export type DayWindows = { key: string; label: string; times: string[] };

// The filled-in slots in order of their start, each with its date and its times as shown.
function sortedWindows(slots: SlotInput[]) {
  return slots
    .filter((slot) => !isEmptySlot(slot))
    .map((slot) => {
      const key = dayKey(slot);
      const start = `${pad(slot.startHour)}:${pad(slot.startMinute)}`;
      const end = `${pad(slot.endHour)}:${pad(slot.endMinute)}`;
      const label = formatCalendarDate(dayFromWire(key));
      return { key, label, start, time: `${start} bis ${end}` };
    })
    .sort((a, b) => a.key.localeCompare(b.key) || a.start.localeCompare(b.start));
}

// Expects slots that passed validation. Windows on the same day share one entry.
export function groupSlotsByDay(slots: SlotInput[]): DayWindows[] {
  const days: DayWindows[] = [];
  for (const { key, label, time } of sortedWindows(slots)) {
    const last = days.at(-1);
    if (last?.key === key) last.times.push(time);
    else days.push({ key, label, times: [time] });
  }
  return days;
}

// Expects slots that passed validation. One row per window, in order, for the table of windows.
export function slotWindows(slots: SlotInput[]): TimeWindowRow[] {
  return sortedWindows(slots).map(({ key, label, time }) => ({
    key: `${key} ${time}`,
    date: label,
    time,
  }));
}

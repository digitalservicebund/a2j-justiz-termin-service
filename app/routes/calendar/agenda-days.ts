import {
  availableNames,
  type AnsweredSlot,
  type FeedAppointment,
} from "~/core/domain/availability";
import { formatDayWithWeekday, formatTime } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { berlinDay } from "~/core/domain/time/time-zone";
import { dayToWire } from "~/core/domain/time/wire";

type Status = "confirmed" | "tentative" | "cancelled";

// One event of the judge's calendar, as the calendar page shows it.
export type AgendaEntry = {
  // The id of the time slot, with the number of the part when the slot is split.
  id: string;
  appointmentId: string;
  aktenzeichen: string;
  // "09:00 bis 10:30"
  time: string;
  // A confirmed hearing, a part of a slot of an open Terminanfrage that may still become one, or a
  // part the answers ruled out.
  status: Status;
  // Who said they are available, for a tentative entry.
  available: string[];
};

export type AgendaDay = {
  // The Berlin day, "YYYY-MM-DD".
  key: string;
  // "Mittwoch, 21. Dezember 2026"
  label: string;
  entries: AgendaEntry[];
};

type Part = TimeRange & { status: Status };

// A slot of an open Terminanfrage, cut into what the answers left of it and the gaps between,
// before and after: 10:00 to 14:00 with 10:00 to 11:00 and 13:00 to 14:00 left becomes three parts,
// the middle one cancelled. A slot without anything left is one cancelled part.
function partsOf({ start, end, remaining }: AnsweredSlot): Part[] {
  const { compare } = Temporal.Instant;
  const parts: Part[] = [];
  let from = start;
  for (const window of remaining) {
    const windowStart = compare(window.start, from) > 0 ? window.start : from;
    const windowEnd = compare(window.end, end) < 0 ? window.end : end;
    if (compare(windowEnd, windowStart) <= 0) continue;
    if (compare(windowStart, from) > 0) {
      parts.push({ start: from, end: windowStart, status: "cancelled" });
    }
    parts.push({ start: windowStart, end: windowEnd, status: "tentative" });
    from = windowEnd;
  }
  if (compare(end, from) > 0) parts.push({ start: from, end, status: "cancelled" });
  return parts;
}

const times = ({ start, end }: TimeRange) => `${formatTime(start)} bis ${formatTime(end)}`;

// The events of the judge's calendar from today on, by Berlin day, earliest first. A confirmed
// Terminanfrage shows the chosen window. An open one shows each slot, split into what the answers
// left of it and, marked as cancelled, what they ruled out. An event that started on an earlier day
// and has not ended yet is still shown, on the day it started.
export function buildAgenda(
  appointments: readonly FeedAppointment[],
  now: Temporal.Instant,
): AgendaDay[] {
  const today = berlinDay(now);
  const events = appointments.flatMap((appointment) => {
    const { id, aktenzeichen, confirmed, slots } = appointment;
    const base = { appointmentId: id, aktenzeichen };
    if (confirmed) {
      return [
        {
          ...base,
          id: confirmed.slotId,
          start: confirmed.start,
          end: confirmed.end,
          status: "confirmed" as const,
          available: [],
        },
      ];
    }
    return slots.flatMap((slot) => {
      const parts = partsOf(slot);
      const available = availableNames(slot);
      return parts.map((part, index) => ({
        ...base,
        ...part,
        id: parts.length === 1 ? slot.id : `${slot.id}-${index + 1}`,
        available: part.status === "tentative" ? available : [],
      }));
    });
  });
  const upcoming = events.filter(
    ({ start, end }) =>
      Temporal.PlainDate.compare(berlinDay(start), today) >= 0 ||
      Temporal.Instant.compare(end, now) > 0,
  );
  upcoming.sort(
    (a, b) =>
      Temporal.Instant.compare(a.start, b.start) ||
      Temporal.Instant.compare(a.end, b.end) ||
      a.aktenzeichen.localeCompare(b.aktenzeichen, "de"),
  );

  const days: AgendaDay[] = [];
  for (const { start, end, ...event } of upcoming) {
    const key = dayToWire(berlinDay(start));
    const entry: AgendaEntry = { ...event, time: times({ start, end }) };
    const last = days.at(-1);
    if (last?.key === key) last.entries.push(entry);
    else days.push({ key, label: formatDayWithWeekday(start), entries: [entry] });
  }
  return days;
}

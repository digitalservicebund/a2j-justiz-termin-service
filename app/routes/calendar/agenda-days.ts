import type { AnsweredSlot, FeedAppointment } from "~/core/domain/availability";
import { formatDayWithWeekday, formatTime } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { berlinDay } from "~/core/domain/time/time-zone";
import { availableNames } from "~/lib/calendar/termin-calendar";

export type AgendaStatus = "confirmed" | "tentative" | "cancelled";

// How the page names each status, next to the event.
export const statusText: Record<AgendaStatus, string> = {
  confirmed: "Bestätigt",
  tentative: "Vorläufig",
  cancelled: "Abgesagt",
};

// One event of the judge's calendar, as the calendar page shows it.
export type AgendaEntry = {
  // The id of the time slot, with the number of the part when the slot is split.
  id: string;
  appointmentId: string;
  aktenzeichen: string;
  // "09:00 bis 10:30"
  time: string;
  // A confirmed hearing, a part of a slot of an open Terminumfrage that may still become one, or a
  // part the answers ruled out.
  status: AgendaStatus;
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

// An entry with its start and end, before the times are written out.
export type AgendaEvent = Omit<AgendaEntry, "time"> & TimeRange;

// "Verfügbar: Person A, Person B" under a tentative entry, why a cancelled one is cancelled.
export const detailsOf = ({ status, available }: Pick<AgendaEntry, "status" | "available">) => {
  if (status === "cancelled") return "Nicht alle Verfahrensbeteiligten sind verfügbar.";
  return available.length > 0 ? `Verfügbar: ${available.join(", ")}` : null;
};

type Part = TimeRange & { status: AgendaStatus };

// A slot of an open Terminumfrage, cut into what the answers left of it and the gaps between,
// before and after: 10:00 to 14:00 with 10:00 to 11:00 and 13:00 to 14:00 left becomes three parts,
// the middle one cancelled. A slot without anything left is one cancelled part.
function partsOf({ start, end, remaining }: AnsweredSlot): Part[] {
  const parts: Part[] = [];
  let from = start;
  for (const window of remaining) {
    const windowStart = window.start > from ? window.start : from;
    const windowEnd = window.end < end ? window.end : end;
    if (windowEnd <= windowStart) continue;
    if (windowStart > from) parts.push({ start: from, end: windowStart, status: "cancelled" });
    parts.push({ start: windowStart, end: windowEnd, status: "tentative" });
    from = windowEnd;
  }
  if (end > from) parts.push({ start: from, end, status: "cancelled" });
  return parts;
}

const times = ({ start, end }: TimeRange) => `${formatTime(start)} bis ${formatTime(end)}`;

// The events of the judge's calendar from today on, earliest first. A confirmed Terminumfrage shows
// the chosen window. An open one shows each slot, split into what the answers left of it and,
// marked as cancelled, what they ruled out. An event that started on an earlier day and has not
// ended yet is still shown.
export function upcomingEvents(appointments: readonly FeedAppointment[], now: Date): AgendaEvent[] {
  const today = berlinDay(now);
  const events = appointments.flatMap((appointment): AgendaEvent[] => {
    const { id, aktenzeichen, confirmed, slots } = appointment;
    const base = { appointmentId: id, aktenzeichen };
    if (confirmed) {
      return [
        {
          ...base,
          id: confirmed.slotId,
          start: confirmed.start,
          end: confirmed.end,
          status: "confirmed",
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
  const upcoming = events.filter(({ start, end }) => berlinDay(start) >= today || end > now);
  upcoming.sort(
    (a, b) =>
      a.start.getTime() - b.start.getTime() ||
      a.end.getTime() - b.end.getTime() ||
      a.aktenzeichen.localeCompare(b.aktenzeichen, "de"),
  );
  return upcoming;
}

// The upcoming events by Berlin day. An event is shown on the day it started.
export function buildAgenda(appointments: readonly FeedAppointment[], now: Date): AgendaDay[] {
  const days: AgendaDay[] = [];
  for (const { start, end, ...event } of upcomingEvents(appointments, now)) {
    const key = berlinDay(start);
    const entry: AgendaEntry = { ...event, time: times({ start, end }) };
    const last = days.at(-1);
    if (last?.key === key) last.entries.push(entry);
    else days.push({ key, label: formatDayWithWeekday(start), entries: [entry] });
  }
  return days;
}

import type { FeedAppointment } from "~/core/domain/availability";
import { formatDayWithWeekday, formatTime } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { berlinDay } from "~/core/domain/time/time-zone";
import { calendarSlotsOf } from "~/lib/calendar/calendar-feed";

// One event of the judge's calendar, as the calendar page shows it.
export type AgendaEntry = {
  // The id of the time slot, like the UID of the event in the feed.
  id: string;
  appointmentId: string;
  aktenzeichen: string;
  // "09:00 bis 10:30"
  time: string;
  // A confirmed hearing, a slot of an open Terminumfrage that may still become one, or one the
  // answers ruled out.
  status: "confirmed" | "tentative" | "cancelled";
  // Who said they are available, for a tentative entry.
  available: string[];
  // What the answers left of a tentative entry, when that is more than one window.
  windows: string[];
};

export type AgendaDay = {
  // The Berlin day, "YYYY-MM-DD".
  key: string;
  // "Mittwoch, 21. Dezember 2026"
  label: string;
  entries: AgendaEntry[];
};

const times = ({ start, end }: TimeRange) => `${formatTime(start)} bis ${formatTime(end)}`;

// The events of the calendar feed from today on, by Berlin day, earliest first. Slots the answers
// ruled out stay in, marked as cancelled, like in the feed. An event that started on an earlier day and
// has not ended yet is still shown, on the day it started.
export function buildAgenda(appointments: readonly FeedAppointment[], now: Date): AgendaDay[] {
  const today = berlinDay(now);
  const events = appointments.flatMap((appointment) =>
    calendarSlotsOf(appointment)
      .filter((slot) => berlinDay(slot.start) >= today || slot.end > now)
      .map((slot) => ({ slot, appointment })),
  );
  events.sort(
    (a, b) =>
      a.slot.start.getTime() - b.slot.start.getTime() ||
      a.slot.end.getTime() - b.slot.end.getTime() ||
      a.appointment.aktenzeichen.localeCompare(b.appointment.aktenzeichen, "de"),
  );

  const days: AgendaDay[] = [];
  for (const { slot, appointment } of events) {
    const key = berlinDay(slot.start);
    const entry: AgendaEntry = {
      id: slot.id,
      appointmentId: appointment.id,
      aktenzeichen: appointment.aktenzeichen,
      time: times(slot),
      status: slot.cancelled ? "cancelled" : slot.confirmed ? "confirmed" : "tentative",
      available: slot.availableNames ?? [],
      windows: (slot.windows ?? []).map(times),
    };
    const last = days.at(-1);
    if (last?.key === key) last.entries.push(entry);
    else days.push({ key, label: formatDayWithWeekday(slot.start), entries: [entry] });
  }
  return days;
}

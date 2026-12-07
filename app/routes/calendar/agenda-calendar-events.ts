import type { FeedAppointment } from "~/core/domain/availability";
import { appointmentPath } from "~/lib/web/paths";

import { type AgendaStatus, detailsOf, statusText, upcomingEvents } from "./agenda-days";

// One event of the calendar views (pilot feature "fullcalendar-views"): the same events the list of
// days shows, with start and end as instants, so that the browser places them in Berlin time.
export type CalendarEvent = {
  id: string;
  // "Verhandlung 574 C 1/26"
  title: string;
  // ISO 8601 in UTC, "2099-01-05T08:00:00.000Z".
  start: string;
  end: string;
  // The page of the Terminumfrage, as the list of days links it.
  path: string;
  status: AgendaStatus;
  // "Vorläufig"
  statusText: string;
  // "Verfügbar: Person A", or why a part is cancelled.
  details: string | null;
};

export function toCalendarEvents(
  appointments: readonly FeedAppointment[],
  now: Date,
): CalendarEvent[] {
  return upcomingEvents(appointments, now).map((event) => ({
    id: event.id,
    title: `Verhandlung ${event.aktenzeichen}`,
    start: event.start.toISOString(),
    end: event.end.toISOString(),
    path: appointmentPath(event.appointmentId),
    status: event.status,
    statusText: statusText[event.status],
    details: detailsOf(event),
  }));
}

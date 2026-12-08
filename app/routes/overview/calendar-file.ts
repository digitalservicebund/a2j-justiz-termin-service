import type { LoaderFunctionArgs } from "react-router";

import { readFeedAppointments } from "~/adapters/appointments/calendar-feed.server";
import { requireRole } from "~/adapters/session/session";
import { getDb } from "~/database/database";
import { appointmentIdOf } from "~/lib/auth/appointment-guard.server";
import { createAppointmentCalendar } from "~/lib/calendar/calendar-feed";
import { TERMIN_CALENDAR_CONTENT_TYPE } from "~/lib/calendar/termin-calendar";
import { requireEnv } from "~/lib/infra/env";
import { notFound } from "~/lib/web/responses";

export const APPOINTMENT_CALENDAR_FILENAME = "terminanfrage.ics";

// The calendar file of the judge's own Terminanfrage, with the events the mails attach and the feed
// holds: a tentative event per proposed slot while it is open, the Termin once it is confirmed.
// Drafts and cancelled Terminanfragen have none, and those of other judges are not found alike.
export async function loader({
  request,
  params,
}: Pick<LoaderFunctionArgs, "request" | "params">): Promise<Response> {
  const user = await requireRole(request, "richter");
  const [appointment] = await readFeedAppointments(getDb(), user.id, appointmentIdOf(params));
  if (!appointment) throw notFound();

  return new Response(createAppointmentCalendar(appointment, requireEnv("BASE_URL")), {
    headers: {
      "Content-Type": TERMIN_CALENDAR_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${APPOINTMENT_CALENDAR_FILENAME}"`,
      "Cache-Control": "no-store",
    },
  });
}

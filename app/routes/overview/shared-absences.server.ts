import { listAppointmentAbsences } from "~/adapters/appointments/absences.server";
import { formatDaySpan } from "~/core/domain/time/format";
import { getDb } from "~/database/database";

import type { SharedAbsencesRow } from "./shared-absences";

// The Abwesenheiten the guests of the appointment shared, worded for the detail page.
export async function loadSharedAbsences(appointmentId: string): Promise<SharedAbsencesRow[]> {
  const shared = await listAppointmentAbsences(getDb(), appointmentId);
  return shared.map(({ participantId, name, absences }) => ({
    participantId,
    name,
    absences: absences.map(({ start, end }) => formatDaySpan(start, end)),
  }));
}

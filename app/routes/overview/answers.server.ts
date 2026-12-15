import { listAppointmentAbsences } from "~/adapters/appointments/absences.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import type { AnsweredSlot } from "~/core/domain/availability";
import { getDb } from "~/database/database";

import type { GuestRow } from "./guests";
import { loadGuestRows } from "./invite.server";

// Everything the court's pages of a published Terminanfrage show about its people: the guests the
// judge listed with their invitations, every Zeitfenster with all answers, and who shared
// Abwesenheiten. Call it once the appointment is known to be the user's own.
export async function loadAnswers(
  userId: string,
  appointmentId: string,
  now: Temporal.Instant,
  { canResend = false }: { canResend?: boolean } = {},
): Promise<{ guests: GuestRow[]; slots: AnsweredSlot[]; absent: Set<string> }> {
  const db = getDb();
  const [guests, availability, absences] = await Promise.all([
    loadGuestRows(userId, appointmentId, now, { canResend }),
    readAvailability(db, appointmentId),
    listAppointmentAbsences(db, appointmentId),
  ]);
  return {
    guests,
    slots: availability.slots,
    absent: new Set(absences.map(({ participantId }) => participantId)),
  };
}

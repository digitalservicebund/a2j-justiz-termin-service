import { redirect } from "react-router";

import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { courtName } from "~/core/domain/court/court";
import { dayToWire } from "~/core/domain/time/wire";
import { reviewWindows, type WindowFilters } from "~/core/domain/window-review.server";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { appointmentPath, reviewFilterPath } from "~/lib/web/paths";

import { peopleOf, type Person } from "./answers";
import type { AppointmentFacts } from "./answers-page";
import { readReviewQuery, reviewSearch, toFilters } from "./review.schema";

type Params = { appointmentId?: string };

// The open Terminanfrage of the judge with what the pages of the choice show about it: its people,
// the answers and the judge's Sitzungstage.
export async function loadChoice(request: Request, params: Params) {
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: "open",
    otherwise: appointmentPath,
  });
  const db = getDb();
  const [availability, guests, schedule] = await Promise.all([
    readAvailability(db, id),
    listGuests(db, user.id, id),
    getHearingSchedule(db, user.id),
  ]);
  return {
    user,
    id,
    facts: {
      id,
      aktenzeichen: appointment.aktenzeichen,
      court: courtName(appointment.courtCode) ?? null,
      responseDeadline: dayToWire(appointment.responseDeadline ?? null),
    } satisfies AppointmentFacts,
    availability,
    people: peopleOf(guests, availability.slots),
    sitzungstage: schedule.sitzungstage,
    hasSitzungstage: schedule.sitzungstage.length > 0,
  };
}

// The choice with the filters of the request (its search, or the submitted form) and the windows
// they leave. A Mindestdauer that is not a duration goes to the filter page, which says so. Other
// parameters that do not fit fall back to their defaults.
export async function loadReview(request: Request, params: Params, source?: FormData) {
  const choice = await loadChoice(request, params);
  const query = readReviewQuery(source ?? new URL(request.url).searchParams);
  const filters = toFilters(
    query,
    choice.people.map((person) => person.id),
  );
  if (!filters) throw redirect(reviewFilterPath(choice.id, reviewSearch(query)));

  const windows = reviewWindows(choice.availability.slots, filters, {
    sitzungstage: choice.sitzungstage,
    minDurationMinutes: choice.availability.minDurationMinutes,
  });
  return { ...choice, query, filters, windows };
}

// The people whose attendance the filters require.
export const requiredPeople = (people: Person[], { required }: WindowFilters) =>
  required === "all" ? people : people.filter((person) => required.has(person.id));

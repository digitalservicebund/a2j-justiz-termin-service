import { redirect, useLoaderData } from "react-router";

import { type Appointment, publishAppointment } from "~/adapters/appointments/appointments.server";
import { listParticipants } from "~/adapters/appointments/participants.server";
import { requireRole } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { courtName } from "~/core/domain/court/court";
import { holidayAt, type Holiday } from "~/core/domain/court/holidays.server";
import { dayFromWire, dayToWire } from "~/core/domain/time/wire";
import { getDb } from "~/database/database";
import {
  appointmentIdOf,
  getOwnAppointment,
  requireOwnAppointment,
} from "~/lib/auth/appointment-guard.server";
import { createdPath, draftPath, OVERVIEW_PATH } from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";
import { inviteAllGuests } from "~/routes/overview/invite.server";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { CreateTerminReview } from "./review";
import { validateCreateTermin, type CreateTerminValues } from "./schema";
import { groupSlotsByDay } from "./slot-days";
import { rangeToSlot } from "./slots";

type Params = { params: { appointmentId?: string } };

const draftValues = (appointment: Appointment): CreateTerminValues => ({
  aktenzeichen: appointment.aktenzeichen,
  courtCode: appointment.courtCode ?? null,
  slots: appointment.slots.map(rangeToSlot),
  responseDeadline: appointment.responseDeadline ?? null,
});

// Complete as the draft page asks for it.
const isComplete = (values: CreateTerminValues) => validateCreateTermin(values).success;

export async function loader({ request, params }: { request: Request } & Params) {
  // Only drafts are reviewed; a published appointment has nothing left to confirm.
  const { user, appointment } = await requireOwnAppointment(request, params, {
    status: "draft",
    otherwise: OVERVIEW_PATH,
  });

  // A draft can be saved half-finished, so it is only reviewed once it is complete.
  const values = draftValues(appointment);
  if (!isComplete(values)) throw redirect(draftPath(appointment.id));
  return {
    user,
    values: { ...values, responseDeadline: dayToWire(values.responseDeadline) },
    court: courtName(values.courtCode) ?? null,
    participants: await listParticipants(getDb(), user.id, appointment.id),
    holidays: holidaysOf(values),
  };
}

// The public holidays at the court on the days of the slots, by day "YYYY-MM-DD".
function holidaysOf({ courtCode, slots }: CreateTerminValues): Record<string, Holiday> {
  return Object.fromEntries(
    groupSlotsByDay(slots).flatMap(({ key }) => {
      const holiday = holidayAt(courtCode, dayFromWire(key));
      return holiday ? [[key, holiday]] : [];
    }),
  );
}

export async function action({ request, params }: { request: Request } & Params) {
  const user = await requireRole(request, "richter");
  const id = appointmentIdOf(params);
  const intent = (await request.formData()).get("intent");

  if (intent === "back") {
    return redirect(draftPath(id));
  }
  if (intent === "create") {
    // The draft may have changed since it was reviewed, so it is checked again before publishing.
    const appointment = await getOwnAppointment(user.id, id);
    const values = draftValues(appointment);
    if (appointment.status === "draft" && !isComplete(values)) {
      return redirect(draftPath(id));
    }
    if (!(await publishAppointment(getDb(), user.id, id))) throw notFound();
    // Invitations that fail are recorded and shown on the next page; they never undo publishing.
    // The judge gets no e-mail about it: they just created it and see it in the overview.
    await inviteAllGuests(user.id, id);
    return redirect(createdPath(id));
  }
  throw badRequest();
}

export default function CreateTerminConfirm() {
  const { user, values, court, participants, holidays } = useLoaderData<typeof loader>();
  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <CreateTerminReview
        values={values}
        court={court}
        participants={participants}
        holidays={holidays}
      />
    </AppShell>
  );
}

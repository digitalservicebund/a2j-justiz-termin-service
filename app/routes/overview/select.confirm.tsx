import { redirect, useLoaderData } from "react-router";

import { confirmAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { KernBody } from "~/components/shared/kern/KernBody";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import { ReviewPage } from "~/components/shared/ReviewPage";
import { remainingOf } from "~/core/domain/availability";
import { courtName } from "~/core/domain/court/court";
import { emailOfInvitedGuest } from "~/core/domain/invitation";
import { formatInstant } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { getDb } from "~/database/database";
import {
  appointmentIdOf,
  getOwnAppointment,
  requireOwnAppointment,
} from "~/lib/auth/appointment-guard.server";
import { sendTerminSelectedEmail } from "~/lib/email/send-termin-selected-email";
import { log } from "~/lib/infra/logging";
import { appointmentPath, selectedPath, selectPath } from "~/lib/web/paths";
import { badRequest } from "~/lib/web/responses";

import { readValues, selectBreadcrumbs, selectionSearch } from "./select.schema";
import { validateSelection } from "./select.validate.server";

import "./select.css";

type Params = { params: { appointmentId?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: "open",
    otherwise: appointmentPath,
  });

  // Without a valid choice there is nothing to review, so the judge picks again.
  const values = readValues(new URL(request.url).searchParams);
  const availability = await readAvailability(getDb(), id);
  const result = validateSelection(
    values,
    remainingOf(availability),
    availability.minDurationMinutes,
  );
  if (!result.success) throw redirect(selectPath(id, selectionSearch(values)));

  return {
    user,
    values,
    aktenzeichen: appointment.aktenzeichen,
    court: courtName(appointment.courtCode) ?? null,
    responseDeadline: appointment.responseDeadline ?? null,
    termin: formatInstant(result.window.start),
  };
}

export async function action({ request, params }: { request: Request } & Params) {
  const user = await requireRole(request, "richter");
  const id = appointmentIdOf(params);
  const form = await request.formData();
  const intent = form.get("intent");
  const values = readValues(form);

  if (intent === "back") return redirect(selectPath(id, selectionSearch(values)));
  if (intent !== "confirm") throw badRequest();

  const appointment = await getOwnAppointment(user.id, id);
  const availability = await readAvailability(getDb(), id);
  const result = validateSelection(
    values,
    remainingOf(availability),
    availability.minDurationMinutes,
  );
  if (!result.success) return redirect(selectPath(id, selectionSearch(values)));
  if (!(await confirmAppointment(getDb(), user.id, id, result.window))) {
    // It was confirmed or cancelled in the meantime, or an answer just took the window away; the
    // detail page shows where the appointment stands.
    return redirect(appointmentPath(id));
  }
  await notifyGuests(user.id, appointment, result.window);
  return redirect(selectedPath(id));
}

// Tells the guests the app invited by e-mail which Termin was chosen. Guests invited through the
// ERV, outside the app or by the universal link are not mailed. Nothing here stops the judge from
// seeing the confirmation: a failure is logged with ids only.
async function notifyGuests(
  userId: string,
  { id, aktenzeichen, courtCode }: { id: string; aktenzeichen: string; courtCode?: string | null },
  termin: TimeRange,
) {
  try {
    const guests = await listGuests(getDb(), userId, id);
    const court = courtName(courtCode) ?? null;
    for (const guest of guests) {
      const to = emailOfInvitedGuest(guest);
      if (!to) continue;
      await sendTerminSelectedEmail({
        to,
        aktenzeichen,
        court,
        termin,
        appointmentId: id,
        participantId: guest.id,
      });
    }
  } catch (error) {
    log.error({ err: error, appointmentId: id }, "Failed to notify guests of the chosen Termin");
  }
}

export default function OverviewSelectConfirm() {
  const { user, values, aktenzeichen, court, responseDeadline, termin } =
    useLoaderData<typeof loader>();
  return (
    <AppShell user={user} breadcrumbs={selectBreadcrumbs}>
      <ReviewPage
        wide
        sections={[
          {
            id: "verhandlungsdaten",
            title: "Verhandlungsdaten",
            editable: false,
            children: (
              <KernDescriptionList>
                <KernDescriptionListItem label="Aktenzeichen">
                  {aktenzeichen}
                </KernDescriptionListItem>
                {court && (
                  <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>
                )}
                <ResponseDeadlineItem day={responseDeadline} />
              </KernDescriptionList>
            ),
          },
          {
            id: "termin",
            title: "Ausgewählter Termin",
            children: <KernBody bold>{termin}</KernBody>,
          },
        ]}
        submit={{ label: "Termin bestätigen", intent: "confirm" }}
      >
        <input type="hidden" name="fenster" value={values.slot} />
        <input type="hidden" name="stunde" value={values.hour} />
        <input type="hidden" name="minute" value={values.minute} />
      </ReviewPage>
    </AppShell>
  );
}

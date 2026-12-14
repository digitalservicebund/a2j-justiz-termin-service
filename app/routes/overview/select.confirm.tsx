import { redirect, useLoaderData } from "react-router";

import { confirmAppointment } from "~/adapters/appointments/appointments.server";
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
import { courtName } from "~/core/domain/court/court";
import { emailOfInvitedGuest } from "~/core/domain/invitation";
import { formatInstant } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { effectiveMinDuration } from "~/core/domain/window-review.server";
import { getDb } from "~/database/database";
import { appointmentIdOf, getOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { sendTerminSelectedEmail } from "~/lib/email/send-termin-selected-email";
import { log } from "~/lib/infra/logging";
import { appointmentPath, selectedPath, startTimePath } from "~/lib/web/paths";
import { badRequest } from "~/lib/web/responses";

import { HiddenFields } from "./choice-page";
import {
  readReviewQuery,
  reviewBreadcrumbs,
  reviewPath,
  reviewSearch,
  type ReviewQuery,
} from "./review.schema";
import { readValues, selectionSearch, type SelectValues } from "./select.schema";
import { loadReview } from "./select.server";
import { validateSelection } from "./select.validate.server";

import "./select.css";

type Params = { params: { appointmentId?: string } };

// Where an invalid choice goes back to: the Startzeit of its window, which in turn sends the judge
// to the windows when the window is gone.
const startOver = (id: string, values: SelectValues, query: ReviewQuery) =>
  values.slot
    ? startTimePath(id, selectionSearch(values, query))
    : reviewPath(id, reviewSearch(query));

// The review checks the choice against the windows that the filters of the search leave, so the
// required people (Teilnahmepflicht) are the ones the judge ticked.
export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, facts, availability, query, filters, windows } = await loadReview(
    request,
    params,
  );

  // Without a valid choice there is nothing to review, so the judge picks again.
  const values = readValues(new URL(request.url).searchParams);
  const result = validateSelection(
    values,
    windows,
    effectiveMinDuration(filters, availability.minDurationMinutes),
  );
  if (!result.success) throw redirect(startOver(id, values, query));

  return {
    user,
    id,
    values,
    hidden: selectionSearch(values, query),
    overviewSearch: reviewSearch(query),
    aktenzeichen: facts.aktenzeichen,
    court: facts.court,
    responseDeadline: facts.responseDeadline,
    termin: formatInstant(result.window.start),
  };
}

export async function action({ request, params }: { request: Request } & Params) {
  const user = await requireRole(request, "richter");
  const id = appointmentIdOf(params);
  const form = await request.formData();
  const intent = form.get("intent");
  const values = readValues(form);
  const query = readReviewQuery(form);

  if (intent === "back") return redirect(startTimePath(id, selectionSearch(values, query)));
  if (intent !== "confirm") throw badRequest();

  const appointment = await getOwnAppointment(user.id, id);
  const { availability, filters, windows } = await loadReview(request, params, form);
  const result = validateSelection(
    values,
    windows,
    effectiveMinDuration(filters, availability.minDurationMinutes),
  );
  if (!result.success) return redirect(startOver(id, values, query));
  // The window lies within what the answers of the ticked people leave. confirmAppointment checks
  // that again under the lock that answers are saved under.
  if (!(await confirmAppointment(getDb(), user.id, id, result.window, filters.required))) {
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
        actorId: userId,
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
  const { user, id, hidden, overviewSearch, aktenzeichen, court, responseDeadline, termin } =
    useLoaderData<typeof loader>();
  return (
    <AppShell user={user} breadcrumbs={reviewBreadcrumbs(id, overviewSearch)}>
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
        <HiddenFields search={hidden} />
      </ReviewPage>
    </AppShell>
  );
}

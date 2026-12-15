import { Link, useLoaderData } from "react-router";

import { listGuests } from "~/adapters/appointments/invitations.server";
import { AppShell } from "~/components/shared/AppShell";
import { CalendarTeaser } from "~/components/shared/CalendarTeaser";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernLink } from "~/components/shared/kern/KernLink";
import { KernStack } from "~/components/shared/kern/KernStack";
import { NextStepsSection, Step } from "~/components/shared/NextSteps";
import { OverviewLink } from "~/components/shared/OverviewLink";
import { ResultBanner } from "~/components/shared/ResultBanner";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { SurveyLinkField } from "~/components/shared/SurveyLinkField";
import { TimeWindowTable } from "~/components/shared/TimeWindowTable";
import { invitationSummary } from "~/core/domain/invitation";
import { formatResponseDeadline } from "~/core/domain/time/format";
import { dayFromWire, dayToWire } from "~/core/domain/time/wire";
import { getDb } from "~/database/database";
import { PUBLISHED, requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import {
  appointmentCalendarPath,
  appointmentPath,
  confirmDraftPath,
  surveyUrl,
} from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";
import { GUESTS_ANCHOR } from "~/routes/overview/guests";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { createdTitle } from "./created-title";
import { slotWindows } from "./slot-days";

import "./created.css";
import { rangeToSlot } from "./slots";

type Params = { params: { appointmentId?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  // A draft has not been published yet, so there is nothing to share.
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: PUBLISHED,
    otherwise: confirmDraftPath,
  });

  // Published appointments always have their token.
  if (!appointment.universalToken) throw notFound();

  const { origin } = new URL(request.url);
  // The app invited the guests when the Terminanfrage was published.
  const { email, erv, notSent } = invitationSummary(
    await listGuests(getDb(), user.id, id),
    Temporal.Now.instant(),
  );
  return {
    user,
    windows: slotWindows(appointment.slots.map(rangeToSlot)),
    // Terminanfragen from before the Rückmeldedatum have none.
    responseDeadline: dayToWire(appointment.responseDeadline ?? null),
    surveyUrl: surveyUrl(origin, appointment.universalToken),
    calendarPath: appointmentCalendarPath(id),
    invited: { email, erv },
    notSent,
    guestsPath: `${appointmentPath(id)}#${GUESTS_ANCHOR}`,
  };
}

function keepFreeTitle(responseDeadline: string | null) {
  return responseDeadline
    ? `Halten Sie sich die vorgeschlagenen Zeitfenster bis zum Rückmeldedatum am ${formatResponseDeadline(dayFromWire(responseDeadline))} frei.`
    : "Halten Sie sich die vorgeschlagenen Zeitfenster frei.";
}

// The guests whose invitation did not go out, with the way to send it again.
function NotSent({ names, guestsPath }: Readonly<{ names: string[]; guestsPath: string }>) {
  return (
    <KernAlert
      type="warning"
      title={
        names.length === 1
          ? `Die Einladung an ${names[0]} konnte nicht gesendet werden.`
          : `Die Einladungen an ${names.join(", ")} konnten nicht gesendet werden.`
      }
    >
      <KernBody className="kern-m-none">
        Sie können sie in der Terminanfrage erneut senden.{" "}
        <KernLink as={Link} to={guestsPath}>
          Zur Terminanfrage
        </KernLink>
      </KernBody>
    </KernAlert>
  );
}

export default function CreateTerminCreated() {
  const { user, windows, responseDeadline, surveyUrl, calendarPath, invited, notSent, guestsPath } =
    useLoaderData<typeof loader>();
  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <SidebarPage current="overview" user={user}>
        <KernStack gap="xl" className="created">
          <ResultBanner inline type="info" title={createdTitle(invited)} />
          {notSent.length > 0 && <NotSent names={notSent} guestsPath={guestsPath} />}
          <OverviewLink />

          <NextStepsSection>
            <Step title={keepFreeTitle(responseDeadline)}>
              <TimeWindowTable windows={windows} />
              <CalendarTeaser
                audience="judge"
                dateSelected={false}
                downloadPath={calendarPath}
                variant="prominent"
              />
            </Step>
            <Step title="Optional: Teilen Sie den Link zur Terminanfrage mit Verfahrensbeteiligten ohne E-Mail-Adresse.">
              <KernBody className="kern-m-none">
                Erwähnen Sie, bis wann Sie sich eine Rückmeldung wünschen.
              </KernBody>
              <SurveyLinkField id="survey-link" url={surveyUrl} />
            </Step>
            <Step title="Sie erhalten eine Benachrichtigung, sobald alle Ihre Anfrage beantwortet haben oder das Rückmeldedatum erreicht wurde." />
            <Step title="Wählen Sie einen passenden Termin und informieren Sie alle Verfahrensbeteiligten und Ihre Servicestelle.">
              <KernBody className="kern-m-none">
                Der Verhandlungstermin-Finder enthält keine formelle Ladung.
              </KernBody>
            </Step>
          </NextStepsSection>
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}

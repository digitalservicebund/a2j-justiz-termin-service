import { useActionData, useLoaderData } from "react-router";

import { AppShell } from "~/components/shared/AppShell";
import { CalendarTeaser } from "~/components/shared/CalendarTeaser";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernStack } from "~/components/shared/kern/KernStack";
import { NextStepsSection, Step } from "~/components/shared/NextSteps";
import { OverviewLink } from "~/components/shared/OverviewLink";
import { ResultBanner } from "~/components/shared/ResultBanner";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { SurveyLinkField } from "~/components/shared/SurveyLinkField";
import { TimeWindowTable } from "~/components/shared/TimeWindowTable";
import { formatResponseDeadline } from "~/core/domain/time/format";
import { PUBLISHED, requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { appointmentCalendarPath, confirmDraftPath, createdPath, surveyUrl } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";
import { Guests } from "~/routes/overview/guests";
import { inviteGuest, loadGuestRows } from "~/routes/overview/invite.server";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { slotWindows } from "./slot-days";
import { rangeToSlot } from "./slots";

import "./created.css";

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
  return {
    user,
    windows: slotWindows(appointment.slots.map(rangeToSlot)),
    // Terminanfragen from before the Rückmeldedatum have none.
    responseDeadline: appointment.responseDeadline ?? null,
    surveyUrl: surveyUrl(origin, appointment.universalToken),
    calendarPath: appointmentCalendarPath(id),
    guests: await loadGuestRows(user.id, id, new Date()),
    // Guests can only be invited while the survey is open.
    canInvite: appointment.status === "open",
  };
}

export function action(args: { request: Request } & Params) {
  return inviteGuest(args, createdPath);
}

function keepFreeTitle(responseDeadline: string | null) {
  return responseDeadline
    ? `Halten Sie sich die vorgeschlagenen Zeitfenster bis zum Rückmeldedatum am ${formatResponseDeadline(responseDeadline)} frei.`
    : "Halten Sie sich die vorgeschlagenen Zeitfenster frei.";
}

export default function CreateTerminCreated() {
  const { user, windows, responseDeadline, surveyUrl, calendarPath, guests, canInvite } =
    useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <SidebarPage current="overview" user={user}>
        <KernStack gap="xl" className="created">
          <ResultBanner inline type="info" title="Sie haben die Terminanfrage erstellt." />
          <OverviewLink />

          {/* The app does not invite anyone by itself: the judge sends each invitation from here. */}
          {guests.length > 0 && (
            <Guests
              guests={guests}
              canInvite={canInvite}
              intro={
                canInvite && (
                  <KernBody>
                    Senden Sie jeder Person ihren persönlichen Link per E-Mail oder über den
                    elektronischen Rechtsverkehr (ERV). Haben Sie eine Person auf anderem Weg
                    eingeladen, markieren Sie sie als eingeladen.
                  </KernBody>
                )
              }
              notSent={result?.notSent}
            />
          )}

          <NextStepsSection>
            <Step title="Optional: Teilen Sie den Link zur Terminanfrage mit Verfahrensbeteiligten ohne E-Mail-Adresse.">
              <KernBody className="kern-m-none">
                Erwähnen Sie, bis wann Sie sich eine Rückmeldung wünschen.
              </KernBody>
              <SurveyLinkField id="survey-link" url={surveyUrl} />
            </Step>
            <Step title={keepFreeTitle(responseDeadline)}>
              <TimeWindowTable windows={windows} />
              <CalendarTeaser
                audience="judge"
                dateSelected={false}
                downloadPath={calendarPath}
                variant="prominent"
              />
            </Step>
            <Step title="Sie erhalten eine Benachrichtigung, sobald alle Verfahrensbeteiligten geantwortet haben." />
            <Step title="Wählen Sie einen passenden Termin und informieren Sie alle Verfahrensbeteiligten ohne E-Mail-Adresse und Ihre Servicestelle.">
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

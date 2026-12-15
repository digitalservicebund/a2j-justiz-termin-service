import { redirect, useLoaderData } from "react-router";

import { getSavedAnswer } from "~/adapters/appointments/survey.server";
import { getSessionUser } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { CalendarTeaser } from "~/components/shared/CalendarTeaser";
import { DefaultPage } from "~/components/shared/DefaultPage";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";
import { classNames } from "~/components/shared/kern/layout";
import { NextStepsSection, Step } from "~/components/shared/NextSteps";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import { ResultBanner } from "~/components/shared/ResultBanner";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { TimeWindowTable, type TimeWindowRow } from "~/components/shared/TimeWindowTable";
import { courtName } from "~/core/domain/court/court";
import { dayToWire } from "~/core/domain/time/wire";
import { getDb } from "~/database/database";
import { requireSurvey } from "~/lib/auth/survey-guard.server";
import { surveyCalendarPath, surveyPath } from "~/lib/web/paths";

import "./survey.css";
import { noMatchBreadcrumbs, surveyBreadcrumbs, windowRows } from "./schema";

type Params = { params: { token?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  const { token, survey } = await requireSurvey(params);

  // Whoever has not answered yet is sent to the form; the participant id is only known after saving.
  const participantId = new URL(request.url).searchParams.get("teilnehmer") ?? "";
  const answer = participantId
    ? await getSavedAnswer(getDb(), survey.appointmentId, participantId)
    : undefined;
  if (!answer) throw redirect(surveyPath(token));

  const windows = windowRows(answer.available);
  return {
    // Guests are not signed in: only a signed-in user gets the sidebar. Never forces a login.
    user: await getSessionUser(request),
    windows,
    // The windows the guest gave, as a file for their own calendar.
    calendarPath: surveyCalendarPath(token, participantId),
    // Only the sorry page shows these: what was proposed, once nothing is left to choose from.
    aktenzeichen: survey.aktenzeichen,
    court: courtName(survey.courtCode) ?? null,
    responseDeadline: dayToWire(survey.responseDeadline),
    proposedWindows: windows.length === 0 ? windowRows(survey.proposedSlots) : [],
  };
}

export default function SurveyResult() {
  const { user, windows, calendarPath, aktenzeichen, court, responseDeadline, proposedWindows } =
    useLoaderData<typeof loader>();
  if (windows.length === 0) {
    return (
      <NoOption
        aktenzeichen={aktenzeichen}
        court={court}
        responseDeadline={responseDeadline}
        windows={proposedWindows}
      />
    );
  }
  const signedIn = Boolean(user);
  const content = (
    <KernStack className={classNames("next-steps__page", signedIn && "survey-result__main")}>
      <Positive windows={windows} calendarPath={calendarPath} responseDeadline={responseDeadline} />
    </KernStack>
  );
  return (
    <AppShell user={user ?? undefined} breadcrumbs={surveyBreadcrumbs}>
      {user ? (
        <SidebarPage current="overview" user={user}>
          {content}
        </SidebarPage>
      ) : (
        <DefaultPage width="content">{content}</DefaultPage>
      )}
    </AppShell>
  );
}

function Positive({
  windows,
  calendarPath,
  responseDeadline,
}: Readonly<{
  windows: TimeWindowRow[];
  calendarPath: string;
  responseDeadline: string | null;
}>) {
  return (
    <>
      <ResultBanner inline type="info" title="Danke für das Angeben Ihrer Verfügbarkeiten." />

      <NextStepsSection>
        <Step title="Halten Sie sich die angegebenen Zeitfenster frei.">
          <TimeWindowTable windows={windows} />
          <CalendarTeaser
            audience="guest"
            dateSelected={false}
            downloadPath={calendarPath}
            variant="prominent"
          />
        </Step>
        <Step title="Weitere Verfahrensbeteiligte geben ihre Verfügbarkeiten an.">
          {responseDeadline && (
            <KernDescriptionList>
              <ResponseDeadlineItem day={responseDeadline} />
            </KernDescriptionList>
          )}
        </Step>
        <Step title="Das Gericht wählt einen passenden Termin aus." />
        <Step title="Sie erhalten die Ladung." />
      </NextStepsSection>
    </>
  );
}

// Shown when the guest has time in none of the windows: then none suits everyone.
function NoOption({
  aktenzeichen,
  court,
  responseDeadline,
  windows,
}: Readonly<{
  aktenzeichen: string;
  court: string | null;
  responseDeadline: string | null;
  windows: TimeWindowRow[];
}>) {
  return (
    <AppShell breadcrumbs={noMatchBreadcrumbs}>
      <div className="survey-result survey-result--no-match">
        <DefaultPage width="content">
          <KernStack gap="xl" className="survey-no-match">
            <ResultBanner
              inline
              type="warning"
              title="Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben."
              message="Das Gericht wird wahrscheinlich eine neue Terminanfrage erstellen."
            />
            <KernStack as="section" gap="sm" aria-labelledby="no-match-verhandlungsdaten">
              <KernHeading size="medium" level={2} id="no-match-verhandlungsdaten">
                Verhandlungsdaten
              </KernHeading>
              <KernDescriptionList column>
                <KernDescriptionListItem label="Aktenzeichen">
                  {aktenzeichen}
                </KernDescriptionListItem>
                {court && (
                  <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>
                )}
                <ResponseDeadlineItem day={responseDeadline} />
              </KernDescriptionList>
            </KernStack>
            {windows.length > 0 && (
              <KernStack as="section" gap="sm" aria-labelledby="no-match-zeitfenster">
                <KernHeading size="medium" level={2} id="no-match-zeitfenster">
                  Zeitfenster
                </KernHeading>
                <TimeWindowTable windows={windows} />
              </KernStack>
            )}
          </KernStack>
        </DefaultPage>
      </div>
    </AppShell>
  );
}

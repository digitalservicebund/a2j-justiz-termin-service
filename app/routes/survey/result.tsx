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
import { courtName } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { requireSurvey } from "~/lib/auth/survey-guard.server";
import { surveyCalendarPath, surveyPath } from "~/lib/web/paths";

import { groupWindows, noMatchBreadcrumbs, surveyBreadcrumbs, type SurveyDay } from "./schema";

import "./survey.css";

type Params = { params: { token?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  const { token, survey } = await requireSurvey(params);

  // Whoever has not answered yet is sent to the form; the participant id is only known after saving.
  const participantId = new URL(request.url).searchParams.get("teilnehmer") ?? "";
  const answer = participantId
    ? await getSavedAnswer(getDb(), survey.appointmentId, participantId)
    : undefined;
  if (!answer) throw redirect(surveyPath(token));

  const days = groupWindows(answer.available);
  return {
    // Guests are not signed in: only a signed-in user gets the sidebar. Never forces a login.
    user: await getSessionUser(request),
    days,
    // The windows the guest gave, as a file for their own calendar.
    calendarPath: surveyCalendarPath(token, participantId),
    // Only the sorry page shows these: what was proposed, once nothing is left to choose from.
    aktenzeichen: survey.aktenzeichen,
    court: courtName(survey.courtCode) ?? null,
    responseDeadline: survey.responseDeadline,
    proposedDays: days.length === 0 ? groupWindows(survey.proposedSlots) : [],
  };
}

export default function SurveyResult() {
  const { user, days, calendarPath, aktenzeichen, court, responseDeadline, proposedDays } =
    useLoaderData<typeof loader>();
  if (days.length === 0) {
    return (
      <NoOption
        aktenzeichen={aktenzeichen}
        court={court}
        responseDeadline={responseDeadline}
        days={proposedDays}
      />
    );
  }
  const signedIn = Boolean(user);
  const content = (
    <KernStack className={classNames("next-steps__page", signedIn && "survey-result__main")}>
      <Positive days={days} calendarPath={calendarPath} responseDeadline={responseDeadline} />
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
  days,
  calendarPath,
  responseDeadline,
}: Readonly<{
  days: ReturnType<typeof groupWindows>;
  calendarPath: string;
  responseDeadline: string | null;
}>) {
  return (
    <>
      <ResultBanner inline type="info" title="Danke für das Angeben Ihrer Verfügbarkeiten." />

      <NextStepsSection>
        <Step title="Halten Sie sich die angegebenen Zeitfenster frei, bis vom Gericht ein Termin festgelegt wurde.">
          <KernDescriptionList>
            {days.map(({ key, label, windows }) => (
              <KernDescriptionListItem key={key} label={label}>
                <ul className="next-steps__times">
                  {windows.map(({ id, time }) => (
                    <li key={id}>{time}</li>
                  ))}
                </ul>
              </KernDescriptionListItem>
            ))}
          </KernDescriptionList>
          <CalendarTeaser
            audience="guest"
            dateSelected={false}
            downloadPath={calendarPath}
            variant="prominent"
          />
        </Step>
        <Step title="Alle anderen Verfahrensbeteiligten geben Ihre Verfügbarkeiten an.">
          {responseDeadline && (
            <KernDescriptionList>
              <ResponseDeadlineItem day={responseDeadline} />
            </KernDescriptionList>
          )}
        </Step>
        <Step title="Das Gericht legt einen passenden Termin fest." />
        <Step title="Sie erhalten die Ladung." />
      </NextStepsSection>
    </>
  );
}

// Also shown right away when no window is left to answer.
export function NoOption({
  aktenzeichen,
  court,
  responseDeadline,
  days,
}: Readonly<{
  aktenzeichen: string;
  court: string | null;
  responseDeadline: string | null;
  days: SurveyDay[];
}>) {
  return (
    <AppShell breadcrumbs={noMatchBreadcrumbs}>
      <div className="survey-result survey-result--no-match">
        <DefaultPage width="content">
          <KernStack gap="xl" className="survey-no-match">
            <ResultBanner
              inline
              type="warning"
              title="Es gibt leider kein Zeitfenster, dass allen Verfahrensbeteiligten passt."
              message="Das Gericht wird wahrscheinlich eine neue Terminumfrage erstellen."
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
            {days.length > 0 && (
              <KernStack as="section" gap="sm" aria-labelledby="no-match-zeitfenster">
                <KernHeading size="medium" level={2} id="no-match-zeitfenster">
                  Zeitfenster
                </KernHeading>
                <KernDescriptionList className="survey-no-match__windows">
                  {days.map(({ key, label, windows }) => (
                    <KernDescriptionListItem key={key} label={label}>
                      {windows.map(({ id, time }) => (
                        <div key={id}>{time}</div>
                      ))}
                    </KernDescriptionListItem>
                  ))}
                </KernDescriptionList>
              </KernStack>
            )}
          </KernStack>
        </DefaultPage>
      </div>
    </AppShell>
  );
}

import { useActionData, useLoaderData } from "react-router";

import { AppShell } from "~/components/shared/AppShell";
import { CalendarTeaser } from "~/components/shared/CalendarTeaser";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { OverviewLink } from "~/components/shared/OverviewLink";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import { ResultBanner } from "~/components/shared/ResultBanner";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { SurveyLinkField } from "~/components/shared/SurveyLinkField";
import { TimeWindowTable, type TimeWindowRow } from "~/components/shared/TimeWindowTable";
import { courtName } from "~/core/domain/court/court";
import { openProgress, type OpenProgress } from "~/core/domain/shared-answers";
import { formatInstant } from "~/core/domain/time/format";
import { isResponseDeadlineReached } from "~/core/domain/time/response-deadline";
import { PUBLISHED, requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import {
  appointmentCalendarPath,
  appointmentPath,
  confirmDraftPath,
  NEW_APPOINTMENT_PATH,
  OVERVIEW_PATH,
  selectPath,
  surveyUrl,
} from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { personRows, slotRows, type PersonRow } from "./answers";
import { loadAnswers } from "./answers.server";
import { GUESTS_ANCHOR } from "./guests";
import { resendInvitation } from "./invite.server";
import { People } from "./people";
import { describeStatus } from "./status";

import "./detail.css";

type Params = { params: { appointmentId?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  // A draft has not been published yet, so it is reviewed first.
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: PUBLISHED,
    otherwise: confirmDraftPath,
  });
  const { aktenzeichen, confirmedSlot } = appointment;
  const court = courtName(appointment.courtCode) ?? null;
  const responseDeadline = appointment.responseDeadline ?? null;
  const windows = slotRows(id, appointment.slots);
  const now = new Date();
  // Invitations can only be sent again while the survey is open.
  const { guests, slots, absent } = await loadAnswers(user.id, id, now, {
    canResend: appointment.status === "open",
  });
  const people = personRows(id, guests, slots, absent);

  if (appointment.status === "confirmed") {
    // A confirmed appointment always has its slot; without it there is nothing to show.
    if (!confirmedSlot) throw notFound();
    return {
      user,
      aktenzeichen,
      court,
      responseDeadline,
      state: "confirmed" as const,
      // Once the Termin is over, the page looks back at it.
      past: confirmedSlot.end < now,
      badge: describeStatus({ status: appointment.status, confirmedSlot }),
      termin: formatInstant(confirmedSlot.start),
      calendarPath: appointmentCalendarPath(id),
      windows,
      people,
    };
  }

  if (appointment.status === "open") {
    if (!appointment.universalToken) throw notFound();
    const { origin } = new URL(request.url);
    return {
      user,
      aktenzeichen,
      court,
      responseDeadline,
      state: "open" as const,
      progress: openProgress({
        slots,
        guestIds: guests.map(({ id: guestId }) => guestId),
        // Guests are unlikely to answer any more, so the page asks the judge to look at the windows.
        deadlineReached:
          responseDeadline !== null && isResponseDeadlineReached(responseDeadline, now),
      }),
      selectUrl: selectPath(id),
      calendarPath: appointmentCalendarPath(id),
      windows,
      people,
      surveyUrl: surveyUrl(origin, appointment.universalToken),
    };
  }

  return {
    user,
    aktenzeichen,
    court,
    responseDeadline,
    state: "cancelled" as const,
    windows,
    people,
  };
}

export function action(args: { request: Request } & Params) {
  return resendInvitation(args, (id) => `${appointmentPath(id)}#${GUESTS_ANCHOR}`);
}

// "Montag, 3. August 2026 um 13:30" becomes "Montag, dem 3. August 2026 um 13:30" for the sentence.
function withDem(termin: string): string {
  return termin.replace(", ", ", dem ");
}

function Verhandlungsdaten({
  aktenzeichen,
  court,
  responseDeadline,
  termin,
}: Readonly<{
  aktenzeichen: string;
  court: string | null;
  responseDeadline: string | null;
  // The chosen Termin, once there is one.
  termin?: string;
}>) {
  return (
    <KernStack
      as="section"
      gap="sm"
      aria-labelledby="detail-verhandlungsdaten"
      className="kern-w-full"
    >
      <KernHeading size="medium" level={2} id="detail-verhandlungsdaten">
        Verhandlungsdaten
      </KernHeading>
      <KernDescriptionList>
        <KernDescriptionListItem label="Aktenzeichen">{aktenzeichen}</KernDescriptionListItem>
        {court && <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>}
        {termin && <KernDescriptionListItem label="Termin am">{termin}</KernDescriptionListItem>}
        <ResponseDeadlineItem day={responseDeadline} />
      </KernDescriptionList>
    </KernStack>
  );
}

function Zeitfenster({ windows }: Readonly<{ windows: TimeWindowRow[] }>) {
  return (
    <KernStack as="section" gap="sm" aria-labelledby="detail-zeitfenster" className="kern-w-full">
      <KernHeading size="medium" level={2} id="detail-zeitfenster">
        Zeitfenster
      </KernHeading>
      <TimeWindowTable windows={windows} />
    </KernStack>
  );
}

export default function OverviewDetail() {
  const detail = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const { user, aktenzeichen, court, responseDeadline, people } = detail;
  const facts = { aktenzeichen, court, responseDeadline };
  return (
    <AppShell
      user={user}
      breadcrumbs={[{ label: "Übersicht", href: OVERVIEW_PATH }, { label: "Terminanfrage" }]}
    >
      <SidebarPage current="overview" user={user}>
        <KernStack gap="xl" align="start" className="overview-detail">
          {detail.state === "confirmed" ? (
            <>
              {detail.past ? (
                <ResultBanner
                  inline
                  type="default"
                  title={`Der Termin war am ${withDem(detail.termin)}.`}
                />
              ) : (
                <ResultBanner
                  inline
                  type="success"
                  title={`Der Termin ist am ${withDem(detail.termin)}.`}
                />
              )}
              <OverviewLink />
              <Verhandlungsdaten {...facts} termin={detail.termin} />
              <People people={people} />
              <Zeitfenster windows={detail.windows} />
              {!detail.past && (
                <CalendarTeaser
                  audience="judge"
                  dateSelected
                  downloadPath={detail.calendarPath}
                  variant="accordion"
                />
              )}
            </>
          ) : detail.state === "open" ? (
            <>
              <OpenBanner
                progress={detail.progress}
                selectUrl={detail.selectUrl}
                surveyUrl={detail.surveyUrl}
              />
              <OverviewLink />
              {/* Without answers the banner carries the link to pass on. */}
              {detail.progress !== "noAnswers" && (
                <SurveyLinkField id="survey-link" url={detail.surveyUrl} />
              )}
              <Verhandlungsdaten {...facts} />
              <People people={people} notSent={result?.notSent} />
              <Zeitfenster windows={detail.windows} />
              <CalendarTeaser
                audience="judge"
                dateSelected={false}
                downloadPath={detail.calendarPath}
                variant="accordion"
              />
            </>
          ) : (
            <NoOptionWorks {...facts} people={people} windows={detail.windows} />
          )}
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}

// The windows that are left are reviewed where the Termin is chosen from them.
function ReviewButton({ selectUrl }: Readonly<{ selectUrl: string }>) {
  return (
    <KernLinkButton to={selectUrl}>
      <KernIcon name="calendar-today" />
      <KernLabel>Zeitfenster überprüfen</KernLabel>
    </KernLinkButton>
  );
}

// The banner of an open Terminanfrage says where the answers stand.
function OpenBanner({
  progress,
  selectUrl,
  surveyUrl,
}: Readonly<{ progress: OpenProgress; selectUrl: string; surveyUrl: string }>) {
  const review = <ReviewButton selectUrl={selectUrl} />;
  switch (progress) {
    case "noAnswers":
      return (
        <ResultBanner
          inline
          type="info"
          title="Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben."
          actions={
            <KernStack gap="lg" align="start">
              {review}
              <SurveyLinkField id="survey-link" url={surveyUrl} />
            </KernStack>
          }
        />
      );
    case "allShared":
      return (
        <ResultBanner
          inline
          type="warning"
          title="Alle erwähnten Verfahrensbeteiligten haben ihre Verfügbarkeiten geteilt."
          message="Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster für alle wieder freizugeben."
          actions={review}
        />
      );
    case "deadlineReached":
      return (
        <ResultBanner
          inline
          type="warning"
          title="Das Rückmeldedatum liegt in der Vergangenheit."
          message="Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben."
          actions={review}
        />
      );
    case "waiting":
      return (
        <ResultBanner
          inline
          type="info"
          title="Die Terminanfrage ist aktiv und die Verfahrensbeteiligten können ihre Verfügbarkeiten teilen."
          actions={review}
        />
      );
  }
}

function NoOptionWorks({
  aktenzeichen,
  court,
  responseDeadline,
  people,
  windows,
}: Readonly<{
  aktenzeichen: string;
  court: string | null;
  responseDeadline: string | null;
  people: PersonRow[];
  windows: TimeWindowRow[];
}>) {
  return (
    <>
      <ResultBanner
        inline
        type="warning"
        title="Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben."
        message="Starten Sie eine neue Terminanfrage."
        actions={
          <KernLinkButton to={NEW_APPOINTMENT_PATH}>
            <KernIcon name="add" />
            <KernLabel>Terminanfrage erstellen</KernLabel>
          </KernLinkButton>
        }
      />
      <OverviewLink />
      <Verhandlungsdaten
        aktenzeichen={aktenzeichen}
        court={court}
        responseDeadline={responseDeadline}
      />
      <People people={people} />
      <Zeitfenster windows={windows} />
    </>
  );
}

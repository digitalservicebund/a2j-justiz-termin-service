import type { ReactNode } from "react";

import { AppShell } from "~/components/shared/AppShell";
import { KernBody } from "~/components/shared/kern/KernBody";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernGrid, KernGridCol } from "~/components/shared/kern/KernGrid";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";
import { BackLink } from "~/components/shared/OverviewLink";
import { ReportProblemButton } from "~/components/shared/ReportProblemButton";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import type { AuthUser } from "~/core/domain/user";
import { appointmentPath, OVERVIEW_PATH } from "~/lib/web/paths";

import "./answers-page.css";

// The facts of the Terminanfrage in the sidebar of the pages below it.
export type AppointmentFacts = {
  id: string;
  aktenzeichen: string;
  court: string | null;
  responseDeadline: string | null;
};

// A page below a published Terminanfrage that shows answers: of one person, of everyone for one
// Zeitfenster, or what they leave of the Zeitfenster. The facts of the Terminanfrage sit in a
// sidebar; the content has a kicker that names what the page is about, the heading, and a link back
// to the Terminanfrage. Without a kicker, the link stands above the heading.
export function AnswersPage({
  user,
  appointment,
  kicker,
  crumb = kicker,
  title,
  subtitle,
  children,
}: Readonly<{
  user: AuthUser;
  appointment: AppointmentFacts;
  // "Verfahrensbeteiligte" or "Zeitfenster", also the last crumb of the breadcrumb.
  kicker?: string;
  // The last crumb of the breadcrumb, when the page has no kicker.
  crumb?: string;
  title: string;
  // A line below the heading, such as the person's contact.
  subtitle?: ReactNode;
  children: ReactNode;
}>) {
  const back = appointmentPath(appointment.id);
  return (
    <AppShell
      user={user}
      breadcrumbs={[
        { label: "Übersicht", href: OVERVIEW_PATH },
        { label: "Terminanfrage", href: back },
        { label: crumb ?? "" },
      ]}
    >
      <div className="kern-container answers-page kern-pt-xl">
        <KernGrid gapY="xl">
          <KernGridCol as="aside" lg={4} aria-label="Terminanfrage">
            <KernDescriptionList column>
              <KernDescriptionListItem label="Aktenzeichen">
                {appointment.aktenzeichen}
              </KernDescriptionListItem>
              {appointment.court && (
                <KernDescriptionListItem label="Gericht">
                  {appointment.court}
                </KernDescriptionListItem>
              )}
              <ResponseDeadlineItem day={appointment.responseDeadline} />
            </KernDescriptionList>
          </KernGridCol>
          <KernGridCol lg={7}>
            <KernStack gap="xl" align="start">
              {kicker ? (
                <KernStack gap="lg" align="start">
                  <KernStack gap="sm">
                    <KernBody size="small" bold muted className="kern-m-none">
                      {kicker}
                    </KernBody>
                    <KernHeading size="large" level={1}>
                      {title}
                    </KernHeading>
                  </KernStack>
                  {subtitle}
                  <BackLink to={back}>Zur Terminanfrage</BackLink>
                </KernStack>
              ) : (
                <KernStack gap="sm" align="start">
                  <BackLink to={back}>Zur Terminanfrage</BackLink>
                  <KernHeading size="large" level={1}>
                    {title}
                  </KernHeading>
                  {subtitle}
                </KernStack>
              )}
              {children}
            </KernStack>
            <ReportProblemButton />
          </KernGridCol>
        </KernGrid>
      </div>
    </AppShell>
  );
}

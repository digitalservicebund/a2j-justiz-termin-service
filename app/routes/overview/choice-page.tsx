import type { ReactNode } from "react";

import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernGrid, KernGridCol } from "~/components/shared/kern/KernGrid";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import type { AuthUser } from "~/core/domain/user";

import type { AppointmentFacts } from "./answers-page";
import { reviewBreadcrumbs } from "./review.schema";

// Carries a search through a form that posts: the window and the filters it was found under.
export function HiddenFields({ search }: Readonly<{ search: string }>) {
  return [...new URLSearchParams(search)].map(([name, value], index) => (
    <input key={`${name}-${index}`} type="hidden" name={name} value={value} />
  ));
}

// A form page of the choice after "Zeitfenster überprüfen": the filters or the Startzeit. The facts
// of the Terminanfrage take a column of their own next to the form on wide screens. The breadcrumb
// leads back to the windows with the filters of the search.
export function ChoicePage({
  user,
  appointment,
  overviewSearch,
  children,
}: Readonly<{
  user: AuthUser;
  appointment: AppointmentFacts;
  overviewSearch: string;
  children: ReactNode;
}>) {
  return (
    <AppShell user={user} breadcrumbs={reviewBreadcrumbs(appointment.id, overviewSearch)}>
      <FlowPage width="wide">
        <KernGrid align="start" gapY="xl">
          <KernGridCol lg={4}>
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
          <KernGridCol lg={7}>{children}</KernGridCol>
        </KernGrid>
      </FlowPage>
    </AppShell>
  );
}

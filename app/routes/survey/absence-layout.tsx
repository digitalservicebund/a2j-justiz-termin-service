import type { ReactNode } from "react";

import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernGrid, KernGridCol } from "~/components/shared/kern/KernGrid";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";

import { surveyBreadcrumbs } from "./schema";

// The Verhandlungsdaten beside the content, as on the other pages of the survey.
export function AbsenceLayout({
  aktenzeichen,
  court,
  responseDeadline,
  children,
}: Readonly<{
  aktenzeichen: string;
  court: string | null;
  responseDeadline: string | null;
  children: ReactNode;
}>) {
  return (
    <AppShell breadcrumbs={surveyBreadcrumbs}>
      <FlowPage width="wide">
        <KernGrid align="start" gapY="xl">
          <KernGridCol lg={5}>
            <KernDescriptionList column>
              <KernDescriptionListItem label="Aktenzeichen">{aktenzeichen}</KernDescriptionListItem>
              {court && <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>}
              <ResponseDeadlineItem day={responseDeadline} />
            </KernDescriptionList>
          </KernGridCol>
          <KernGridCol lg={7}>{children}</KernGridCol>
        </KernGrid>
      </FlowPage>
    </AppShell>
  );
}

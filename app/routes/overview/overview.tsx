import { Form, redirect, useLoaderData, useSubmit } from "react-router";

import { listAppointments } from "~/adapters/appointments/appointments.server";
import { requireUser } from "~/adapters/session/session";
import { hasCompletedSetup } from "~/adapters/users/richter.server";
import { A2JIcon } from "~/components/shared/a2j/A2JIcon";
import { AppShell } from "~/components/shared/AppShell";
import { EmptyState } from "~/components/shared/EmptyState";
import { KernBadge } from "~/components/shared/kern/KernBadge";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormSelect } from "~/components/shared/kern/KernFormSelect";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { classNames, clusterClassName } from "~/components/shared/kern/layout";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { courtName } from "~/core/domain/court/court";
import { hasRole } from "~/core/domain/user";
import { getDb } from "~/database/database";
import type { AppointmentStatus } from "~/database/types";
import {
  ADMIN_PATH,
  appointmentPath,
  draftPath,
  NEW_APPOINTMENT_PATH,
  SETUP_PATH,
} from "~/lib/web/paths";

import { applyOverviewQuery, parseOverviewQuery, sortLabels } from "./query";
import {
  describeStatus,
  overviewState,
  overviewStateLabels,
  overviewStateOrder,
  type BadgeIcon,
} from "./status";

import "./overview.css";

// Drafts continue on their confirmation page, all other states have a detail page.
const NO_AKTENZEICHEN = "Ohne Aktenzeichen";

function detailHref(id: string, status: AppointmentStatus): string {
  // A draft may be incomplete, so it reopens in the form, not in the review.
  return status === "draft" ? draftPath(id) : appointmentPath(id);
}

export async function loader({ request }: { request: Request }) {
  const user = await requireUser(request);
  // Everyone lands here after signing in. An administrator who is no judge has no Terminanfragen
  // and goes on to the administration; anyone else without the role of a judge may not see it.
  if (!hasRole(user, "richter")) {
    if (hasRole(user, "admin")) throw redirect(ADMIN_PATH);
    throw new Response("Forbidden", { status: 403 });
  }
  // A judge is sent through the setup until it is done. Other pages, such as a link to a
  // Terminanfrage, open as they are.
  if (!(await hasCompletedSetup(getDb(), user.id))) {
    throw redirect(SETUP_PATH);
  }
  const query = parseOverviewQuery(new URL(request.url).searchParams);
  const appointments = await listAppointments(getDb(), user.id);
  const now = Temporal.Now.instant();
  return {
    user,
    query,
    // Tells "no appointments at all" from "none match the filter".
    hasAppointments: appointments.length > 0,
    entries: applyOverviewQuery(
      appointments.map((appointment) => ({
        ...appointment,
        state: overviewState(appointment, now),
      })),
      query,
    ).map(({ id, aktenzeichen, courtCode, status, state: _state, ...appointment }) => ({
      id,
      // A draft can be saved before an Aktenzeichen is entered.
      aktenzeichen: aktenzeichen.trim() === "" ? NO_AKTENZEICHEN : aktenzeichen,
      court: courtName(courtCode) ?? null,
      href: detailHref(id, status),
      badge: describeStatus({ status, ...appointment }, now),
    })),
  };
}

function BadgeIconOf({ icon }: Readonly<{ icon: BadgeIcon }>) {
  return icon.set === "kern" ? <KernIcon name={icon.name} /> : <A2JIcon name={icon.name} />;
}

export default function Overview() {
  const { user, query, hasAppointments, entries } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  return (
    <AppShell user={user} breadcrumbs={[{ label: "Übersicht" }]}>
      <SidebarPage current="overview" user={user} spacing="roomy">
        <KernStack gap="xl" align="start" className="overview__content">
          <h1 className="kern-sr-only">Übersicht</h1>
          <KernLinkButton to={NEW_APPOINTMENT_PATH}>
            <KernIcon name="add" />
            <KernLabel>Terminanfrage erstellen</KernLabel>
          </KernLinkButton>

          {/* Without any Terminanfrage there is nothing to sort or filter: a grey block says so in
              place of the table. When the filter matches none, the controls stay so the filter can
              be changed, and the block stands in for the table. */}
          {hasAppointments ? (
            <>
              {/* With JavaScript every change submits; the button applies the choice without it. The
              page's only search landmark, so it needs no name. */}
              <search>
                <Form
                  method="get"
                  className={classNames(
                    "overview__controls",
                    clusterClassName({ gap: "lg", align: "end" }),
                  )}
                  onChange={(event) => submit(event.currentTarget)}
                >
                  <KernFormSelect id="sort" name="sort" label="Sortieren" defaultValue={query.sort}>
                    {Object.entries(sortLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </KernFormSelect>
                  <KernFormSelect
                    id="filter"
                    name="filter"
                    label="Status"
                    defaultValue={query.filter}
                  >
                    <option value="none">Alle Status</option>
                    {overviewStateOrder.map((state) => (
                      <option key={state} value={state}>
                        {overviewStateLabels[state]}
                      </option>
                    ))}
                  </KernFormSelect>
                  <KernButton type="submit" style="secondary">
                    <KernLabel>Anwenden</KernLabel>
                  </KernButton>
                </Form>
              </search>

              {entries.length === 0 ? (
                <EmptyState>Keine Terminanfragen für diesen Filter.</EmptyState>
              ) : (
                /* On a narrow screen the table scrolls inside its own region instead of widening the page. */
                <section className="overview__table-scroll kern-w-full" aria-label="Terminanfragen">
                  <KernTable
                    className="overview__table kern-w-full"
                    caption="Terminanfragen"
                    hideCaption
                    striped
                  >
                    <KernTableHead>
                      <KernRow>
                        <KernColumn>Aktenzeichen</KernColumn>
                        <KernColumn>Status</KernColumn>
                        <KernColumn variant="action">Aktionen</KernColumn>
                      </KernRow>
                    </KernTableHead>
                    <KernTableBody>
                      {entries.map(({ id, aktenzeichen, court, href, badge }) => (
                        <KernRow key={id}>
                          <KernCell>
                            {aktenzeichen}
                            {/* The space keeps the two apart for screen readers. */}
                            {court && (
                              <>
                                {" "}
                                <span className="overview__court">{court}</span>
                              </>
                            )}
                          </KernCell>
                          <KernCell>
                            <KernBadge type={badge.type}>
                              <BadgeIconOf icon={badge.icon} />
                              <KernLabel>{badge.text}</KernLabel>
                            </KernBadge>
                          </KernCell>
                          <KernCell variant="action">
                            <KernLinkButton
                              style="secondary"
                              className="kern-btn--x-small"
                              to={href}
                              title="Öffnen"
                            >
                              <KernIcon name="arrow-forward" size="small" />
                              <KernLabel className="kern-sr-only">
                                {`Terminanfrage ${aktenzeichen} öffnen`}
                              </KernLabel>
                            </KernLinkButton>
                          </KernCell>
                        </KernRow>
                      ))}
                    </KernTableBody>
                  </KernTable>
                </section>
              )}
            </>
          ) : (
            <EmptyState>Sie haben keine Terminanfrage.</EmptyState>
          )}
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}

import { Link, useLoaderData } from "react-router";

import { readFeedAppointments } from "~/adapters/appointments/calendar-feed.server";
import { requireUser } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { KernBadge } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLink } from "~/components/shared/kern/KernLink";
import { KernStack } from "~/components/shared/kern/KernStack";
import { classNames } from "~/components/shared/kern/layout";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { getDb } from "~/database/database";
import { appointmentPath, CALENDAR_SUBSCRIBE_PATH } from "~/lib/web/paths";

import { buildAgenda, type AgendaEntry } from "./agenda-days";

import "./agenda.css";

export async function loader({ request }: { request: Request }) {
  const user = await requireUser(request);
  const appointments = await readFeedAppointments(getDb(), user.id);
  return { user, days: buildAgenda(appointments, new Date()) };
}

const statusBadge = {
  confirmed: { type: "success", text: "Bestätigt" },
  tentative: { type: "info", text: "Vorläufig" },
  cancelled: { type: "custom-grey", text: "Abgesagt" },
} as const;

// "Mögliche Zeiträume: 09:30 bis 10:30, 11:00 bis 12:00 · Verfügbar: Person A"
const detailsOf = ({ status, windows, available }: AgendaEntry) =>
  [
    status === "cancelled" ? "Nicht alle Verfahrensbeteiligten sind verfügbar." : null,
    windows.length > 0 ? `Mögliche Zeiträume: ${windows.join(", ")}` : null,
    available.length > 0 ? `Verfügbar: ${available.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

function Entry({ entry }: Readonly<{ entry: AgendaEntry }>) {
  const badge = statusBadge[entry.status];
  const details = detailsOf(entry);
  return (
    <li
      className={classNames(
        "agenda__entry",
        entry.status === "cancelled" && "agenda__entry--cancelled",
      )}
    >
      <KernBody className="agenda__time kern-m-none">{entry.time}</KernBody>
      <div className="agenda__headline">
        <KernLink as={Link} to={appointmentPath(entry.appointmentId)}>
          Verhandlung {entry.aktenzeichen}
        </KernLink>
        <KernBadge type={badge.type}>{badge.text}</KernBadge>
      </div>
      {details && (
        <KernBody size="small" className="agenda__details kern-m-none">
          {details}
        </KernBody>
      )}
    </li>
  );
}

export default function Agenda() {
  const { user, days } = useLoaderData<typeof loader>();
  return (
    <AppShell user={user} breadcrumbs={[{ label: "Kalender" }]}>
      <SidebarPage current="agenda" user={user} spacing="roomy">
        <KernStack gap="xl" className="agenda">
          <KernStack gap="sm" align="start">
            <KernHeading size="x-large" level={1} className="kern-m-none">
              Kalender
            </KernHeading>
            <KernBody className="kern-m-none">
              Ihre bestätigten Termine und die vorläufigen Zeitfenster offener Terminumfragen ab
              heute. Zeitfenster, die nicht mehr in Frage kommen, sind als abgesagt markiert. Sie
              stehen auch in Ihrem{" "}
              <KernLink as={Link} to={CALENDAR_SUBSCRIBE_PATH}>
                abonnierten Kalender
              </KernLink>
              .
            </KernBody>
          </KernStack>

          {days.length === 0 ? (
            <KernBody>Ab heute stehen keine Termine und keine vorläufigen Zeitfenster an.</KernBody>
          ) : (
            days.map(({ key, label, entries }) => (
              // A plain section, not a landmark: the headings are how screen readers move between
              // days, and a landmark per day would only clutter the list of landmarks.
              <section key={key}>
                <KernHeading size="medium" level={2} id={`tag-${key}`} className="kern-mb-sm">
                  {label}
                </KernHeading>
                <ul className="agenda__entries" aria-labelledby={`tag-${key}`}>
                  {entries.map((entry) => (
                    <Entry key={entry.id} entry={entry} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}

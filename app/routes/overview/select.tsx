import { Link, useLoaderData } from "react-router";

import { KernBadge } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernLink } from "~/components/shared/kern/KernLink";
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
import { windowKey } from "~/core/domain/availability";
import { reviewFilterPath, startTimePath } from "~/lib/web/paths";

import { describeWindow } from "./answers";
import { AnswersPage } from "./answers-page";
import { filterBadges, reviewSearch, unansweredNote } from "./review.schema";
import { windowSearch } from "./select.schema";
import { loadReview, requiredPeople } from "./select.server";

import "./select.css";

type Params = { params: { appointmentId?: string } };

// "Zeitfenster überprüfen": what the answers leave of the proposed Zeitfenster under the judge's
// filters, one row per window, each leading to the Startzeit.
export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, facts, availability, people, hasSitzungstage, query, filters, windows } =
    await loadReview(request, params);

  const answered = new Set(
    availability.slots.flatMap(({ responses }) =>
      responses.map(({ participantId }) => participantId),
    ),
  );
  const search = reviewSearch(query);
  return {
    user,
    appointment: facts,
    badges: filterBadges(filters, { people: people.length, hasSitzungstage }),
    filterHref: reviewFilterPath(id, search || undefined),
    // People without any answer do not narrow the windows; the page says how many there are.
    unanswered: requiredPeople(people, filters).filter(({ id: person }) => !answered.has(person))
      .length,
    rows: windows.map((window) => {
      const key = windowKey(window);
      return { key, ...describeWindow(window), href: startTimePath(id, windowSearch(key, query)) };
    }),
  };
}

export default function ReviewWindows() {
  const { user, appointment, badges, filterHref, unanswered, rows } =
    useLoaderData<typeof loader>();
  return (
    <AnswersPage
      user={user}
      appointment={appointment}
      crumb="Zeitfenster überprüfen"
      title="Überprüfen Sie die Zeitfenster"
    >
      <KernStack gap="md" align="start">
        <KernCluster as="ul" gap="sm" aria-label="Filter">
          {badges.map((badge) => (
            <li key={badge}>
              <KernBadge type="custom-grey">{badge}</KernBadge>
            </li>
          ))}
        </KernCluster>
        <KernLinkButton style="secondary" className="kern-btn--small" to={filterHref}>
          Filter bearbeiten
        </KernLinkButton>
      </KernStack>
      {unanswered > 0 && <KernBody className="kern-m-none">{unansweredNote(unanswered)}</KernBody>}
      <div className="review-windows">
        <KernTable caption="Zeitfenster" hideCaption striped className="kern-w-full">
          <KernTableHead>
            <KernRow>
              <KernColumn>Datum</KernColumn>
              <KernColumn>Uhrzeit</KernColumn>
              <KernColumn variant="action">Aktionen</KernColumn>
            </KernRow>
          </KernTableHead>
          <KernTableBody>
            {rows.length === 0 ? (
              <KernRow>
                <KernCell colSpan={3} className="review-windows__empty">
                  <KernStack gap="sm" align="center">
                    <KernBody className="kern-m-none">
                      Keine Zeitfenster für diese Filterauswahl verfügbar.
                    </KernBody>
                    <KernLink as={Link} to={filterHref}>
                      Filter anpassen
                    </KernLink>
                  </KernStack>
                </KernCell>
              </KernRow>
            ) : (
              rows.map(({ key, date, time, href }) => (
                <KernRow key={key}>
                  <KernCell>{date}</KernCell>
                  <KernCell>{time}</KernCell>
                  <KernCell variant="action">
                    <KernLinkButton
                      className="kern-btn--small"
                      to={href}
                      aria-label={`Termin auswählen: ${date}, ${time}`}
                    >
                      Termin auswählen
                    </KernLinkButton>
                  </KernCell>
                </KernRow>
              ))
            )}
          </KernTableBody>
        </KernTable>
      </div>
    </AnswersPage>
  );
}

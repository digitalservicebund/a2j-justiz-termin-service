import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";

import { CALENDAR_SUBSCRIBE_PATH } from "~/lib/web/paths";

import { A2JIcon } from "./a2j/A2JIcon";
import { KernBody } from "./kern/KernBody";
import { KernCluster } from "./kern/KernCluster";
import { KernHeading } from "./kern/KernHeading";
import { KernIcon } from "./kern/KernIcon";
import { KernLabel } from "./kern/KernLabel";
import { KernLinkButton } from "./kern/KernLinkButton";
import { KernStack } from "./kern/KernStack";

import "./CalendarTeaser.css";

type CalendarTeaserProps = {
  // Judges can also subscribe to their calendar feed; guests can only download a file.
  audience: "judge" | "guest";
  // Once the Termin is chosen, the file holds the Termin instead of the proposed time windows.
  dateSelected: boolean;
  // The calendar file to download, below the base path.
  downloadPath: string;
  // "prominent" sits in a step of the next steps, "accordion" folds away on a detail page.
  variant: "prominent" | "accordion";
  // The level of the heading in the page outline: one below the step or section it belongs to.
  level?: 2 | 3 | 4;
};

export function calendarTeaserHeading(dateSelected: boolean) {
  return dateSelected ? "Termin im Kalender speichern" : "Terminblocker im Kalender speichern";
}

const DOWNLOAD_ONCE = {
  open: "Wenn Sie die Datei öffnen, speichern Sie die Zeitfenster und Termine einmalig in Ihrem Kalender.",
  selected: "Wenn Sie die Datei öffnen, speichern Sie den Termin einmalig in Ihrem Kalender.",
};
const NOT_UPDATED = "Änderungen werden nicht automatisch aktualisiert.";

export function calendarTeaserText({
  audience,
  dateSelected,
}: Pick<CalendarTeaserProps, "audience" | "dateSelected">) {
  const once = dateSelected ? DOWNLOAD_ONCE.selected : DOWNLOAD_ONCE.open;
  if (audience === "guest") return `${once} ${NOT_UPDATED}`;
  // Once the Termin is chosen, nothing is proposed any more: the text only speaks of the Termin.
  const subscribe = dateSelected
    ? "Wählen Sie „Kalender abonnieren“, um Ihre Termine automatisch in Ihrem Kalender zu aktualisieren."
    : "Wählen Sie „Kalender abonnieren“, um vorgeschlagene Zeitfenster und Termine automatisch in Ihrem Kalender zu aktualisieren.";
  return `${subscribe} Oder wählen Sie „Termindatei herunterladen“. ${once} ${NOT_UPDATED}`;
}

function Actions({
  audience,
  downloadPath,
}: Pick<CalendarTeaserProps, "audience" | "downloadPath">) {
  return (
    <KernCluster gapX="md">
      {audience === "judge" && (
        <KernLinkButton
          style="secondary"
          className="kern-btn--x-small"
          to={CALENDAR_SUBSCRIBE_PATH}
        >
          <A2JIcon name="calendar-add" size="small" />
          <KernLabel>Kalender abonnieren</KernLabel>
        </KernLinkButton>
      )}
      {/* A file, not a page: the browser downloads it instead of the router navigating to it. */}
      <KernLinkButton
        style="secondary"
        className="kern-btn--x-small"
        to={downloadPath}
        reloadDocument
        download
      >
        <KernIcon name="download" size="small" />
        <KernLabel>Termindatei herunterladen</KernLabel>
      </KernLinkButton>
    </KernCluster>
  );
}

// Offers to put the proposed time windows or the chosen Termin into the user's own calendar: by
// subscribing to the judge's calendar feed or by downloading a calendar file once.
export function CalendarTeaser({
  audience,
  dateSelected,
  downloadPath,
  variant,
  level = variant === "accordion" ? 2 : 4,
}: Readonly<CalendarTeaserProps>) {
  const heading = calendarTeaserHeading(dateSelected);
  const text = calendarTeaserText({ audience, dateSelected });

  if (variant === "accordion") {
    return (
      <Accordion
        heading={heading}
        text={text}
        level={level}
        actions={<Actions audience={audience} downloadPath={downloadPath} />}
      />
    );
  }

  return (
    <KernStack as="section" gap="sm" align="start" className="calendar-teaser">
      <KernHeading size="title" level={level} className="kern-m-none">
        {heading} <span className="calendar-teaser__optional">- Optional</span>
      </KernHeading>
      <KernBody className="kern-m-none">{text}</KernBody>
      <Actions audience={audience} downloadPath={downloadPath} />
    </KernStack>
  );
}

// The id of the folded-away teaser. A link to it opens it: browsers open a <details> that holds the
// target of the link, and once hydrated the page does it itself, also for links within the app.
export const CALENDAR_TEASER_ID = "kalender-speichern";

// Closed until opened: it is an extra, not part of the page's main task. Works without JavaScript.
function Accordion({
  heading,
  text,
  level,
  actions,
}: Readonly<{ heading: string; text: string; level: 2 | 3 | 4; actions: ReactNode }>) {
  const { hash } = useLocation();
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (hash === `#${CALENDAR_TEASER_ID}` && details.current) details.current.open = true;
  }, [hash]);

  return (
    <details ref={details} className="kern-accordion calendar-teaser calendar-teaser--accordion">
      <summary className="kern-accordion__header">
        <KernHeading size="title" level={level}>
          {heading}
        </KernHeading>
      </summary>
      {/* The target is inside the hidden part: only then does the browser open the <details>. */}
      <div className="kern-accordion__body" id={CALENDAR_TEASER_ID}>
        <KernStack gap="sm" align="start">
          <KernBody className="kern-m-none">{text}</KernBody>
          {actions}
        </KernStack>
      </div>
    </details>
  );
}

import { CALENDAR_TEASER_ID } from "~/components/shared/CalendarTeaser";
import { formatInstant } from "~/core/domain/time/format";
import {
  appointmentCalendarPath,
  ervInvitationPdfPath,
  selectPath,
  surveyUrl,
} from "~/lib/web/paths";
import { groupSlotsByDay } from "~/routes/draft/slot-days";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./detail";
import OverviewDetail from "./detail";
import type { GuestRow } from "./guests";
import { invitationLabel } from "./invitation";
import { describeStatus } from "./status";

const id = "kitchen-sink-appointment";

// Berlin wall-clock time, as the loader's rangeToSlot() gives it. That function needs Temporal, which
// is server-only, so the kitchen sink cannot call it in the browser.
const slot = (day: string, startHour: string, endHour: string) => ({
  day,
  month: "11",
  year: "2099",
  startHour,
  startMinute: "00",
  endHour,
  endMinute: "00",
});

const days = groupSlotsByDay([
  slot("09", "10", "14"),
  slot("11", "09", "11"),
  slot("11", "14", "17"),
]);

const invitedAt = formatInstant(new Date("2099-10-01T08:15:00Z"));

const notInvited: GuestRow[] = [
  {
    id: "g1",
    email: "person.a@example.com",
    safeId: null,
    name: "Person A",
    ervPdf: null,
    invitations: [],
  },
  {
    id: "g2",
    email: null,
    safeId: "DE.Justiz.00000000-0000-0000-0000-000000000000.0000",
    name: "Person B",
    ervPdf: ervInvitationPdfPath(id, "g2"),
    invitations: [],
  },
  {
    id: "g3",
    email: "guest.c@example.com",
    safeId: null,
    name: null,
    ervPdf: null,
    invitations: [],
  },
];

const invited: GuestRow[] = notInvited.map((guest, index) => ({
  ...guest,
  invitations: [
    index === 1
      ? { label: invitationLabel("erv", "failed"), state: "failed" as const, at: invitedAt }
      : { label: invitationLabel("email", "sent"), state: "sent" as const, at: invitedAt },
  ],
}));

const base = {
  user: judge,
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  days,
};

const calendarPath = appointmentCalendarPath(id);

// The teaser is a <details> the page renders closed, while Figma shows it open.
const accordionClosed =
  "Akkordeon standardmäßig geschlossen; Figma zeigt es geöffnet (bewusste Abweichung bzw. möglicher Fehler im Figma-Entwurf)";

const open = {
  ...base,
  state: "open" as const,
  deadlineReached: false,
  calendarPath,
  selectUrl: selectPath(id),
  surveyUrl: surveyUrl("https://example.com", "kitchen-sink-token"),
};

const upcomingSlot = {
  start: new Date("2099-11-11T13:30:00Z"),
  end: new Date("2099-11-11T16:00:00Z"),
};
const pastSlot = {
  start: new Date("2001-11-12T12:30:00Z"),
  end: new Date("2001-11-12T14:00:00Z"),
};

const confirmed = {
  ...base,
  state: "confirmed" as const,
  calendarPath,
  past: false,
  badge: describeStatus({ status: "confirmed", confirmedSlot: upcomingSlot }),
  termin: formatInstant(upcomingSlot.start),
  guests: invited,
};

const openDiffers =
  "Banner „Die Terminumfrage ist aktiv …“ statt „Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben.“; Button „Termin auswählen“ statt „Zeitfenster überprüfen“; Umfrage-Link als Textfeld mit Kopier-Hinweis unter dem Banner statt Link und Button „Link zur Terminanfrage kopieren“ im Banner; Verhandlungsdaten untereinander statt zweispaltig; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte mit Spalten Person/Einladung/Einladen und Einladen-Buttons statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; Seitenleiste mit zusätzlichem Punkt „Kalender“; „Terminumfrage“ statt „Terminanfrage“ im Breadcrumb";

const confirmedDiffers =
  "Banner ohne „dem“ im Datum; Verhandlungsdaten untereinander statt zweispaltig, ohne „Termin am“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte mit Spalten Person/Einladung statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; Seitenleiste mit zusätzlichem Punkt „Kalender“; „Terminumfrage“ statt „Terminanfrage“ im Breadcrumb";

const dateSelectedText =
  "Termin steht fest: Text nennt keine vorgeschlagenen Zeitfenster (bewusste Abweichung von Figma)";

export const overviewDetailEntry = kitchenSinkEntry<typeof route>({
  id: "terminumfrage",
  title: "Terminumfrage",
  path: "/overview/:appointmentId",
  figma: figma("2305-194496"),
  Component: OverviewDetail,
  states: {
    offen: {
      title: "Offen für Rückmeldungen",
      figma: figma("2829-131274"),
      status: { kind: "differs", reason: `${openDiffers}; ${accordionClosed}` },
      loaderData: { ...open, guests: notInvited },
    },
    "offen-kalender-geoeffnet": {
      title: "Offen: „Terminblocker im Kalender speichern“ aufgeklappt",
      figma: figma("2829-131274"),
      status: { kind: "differs", reason: `${openDiffers}; ${accordionClosed}` },
      fragment: CALENDAR_TEASER_ID,
      loaderData: { ...open, guests: notInvited },
    },
    "rueckmeldedatum-erreicht": {
      title: "Rückmeldedatum erreicht",
      figma: figma("2508-148669"),
      status: {
        kind: "differs",
        reason: `Warnung als Banner der Seite wie die anderen Zustände (Überschrift „Das Rückmeldedatum wurde erreicht.“ als Überschrift der Seite); Umfrage-Link als Textfeld unter dem Banner (Figma zeigt ihn nicht); „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); „Zeitfenster überprüfen“ führt zu „Termin auswählen“; Verhandlungsdaten untereinander statt zweispaltig; Verfahrensbeteiligte mit Spalten Person/Einladung/Einladen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; ${accordionClosed}`,
      },
      loaderData: { ...open, deadlineReached: true, guests: invited },
    },
    "offen-ohne-rueckmeldedatum": {
      title: "Offen, ohne Rückmeldedatum (Terminumfrage von vor dem Rückmeldedatum)",
      status: { kind: "needs-design" },
      loaderData: { ...open, responseDeadline: null, guests: notInvited },
    },
    "offen-eingeladen": {
      title: "Offen, Verfahrensbeteiligte eingeladen",
      status: { kind: "needs-design" },
      loaderData: { ...open, guests: invited },
    },
    "einladung-fehlgeschlagen": {
      title: "E-Mail-Einladung nicht gesendet",
      status: { kind: "needs-design" },
      loaderData: { ...open, guests: notInvited },
      actionData: { notSent: "Person A" },
    },
    "ohne-verfahrensbeteiligte": {
      title: "Offen, ohne Verfahrensbeteiligte",
      status: { kind: "needs-design" },
      loaderData: { ...open, guests: [] },
    },
    termin: {
      title: "Termin bestätigt",
      figma: figma("2829-131279"),
      status: {
        kind: "differs",
        reason: `${confirmedDiffers}; ${accordionClosed}; ${dateSelectedText}`,
      },
      loaderData: confirmed,
    },
    "termin-kalender-geoeffnet": {
      title: "Termin bestätigt: „Termin im Kalender speichern“ aufgeklappt",
      figma: figma("2829-131279"),
      status: {
        kind: "differs",
        reason: `${confirmedDiffers}; ${accordionClosed}; ${dateSelectedText}`,
      },
      fragment: CALENDAR_TEASER_ID,
      loaderData: confirmed,
    },
    "termin-vergangen": {
      title: "Termin vorbei",
      figma: figma("2327-67960"),
      status: {
        kind: "differs",
        reason:
          "Verhandlungsdaten untereinander statt zweispaltig, ohne „Termin am“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte mit Spalten Person/Einladung statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; Seitenleiste mit zusätzlichem Punkt „Kalender“; „Terminumfrage“ statt „Terminanfrage“ im Breadcrumb",
      },
      loaderData: {
        ...base,
        state: "confirmed",
        calendarPath,
        past: true,
        badge: describeStatus({ status: "confirmed", confirmedSlot: pastSlot }),
        termin: formatInstant(pastSlot.start),
        guests: invited,
      },
    },
    "kein-zeitfenster": {
      title: "Kein Zeitfenster passt",
      status: { kind: "needs-design" },
      loaderData: { ...base, state: "cancelled", guests: invited },
    },
  },
});

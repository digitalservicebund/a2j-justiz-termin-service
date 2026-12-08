import { formatInstant } from "~/core/domain/time/format";
import {
  appointmentCalendarPath,
  ervInvitationPdfPath,
  selectPath,
  surveyUrl,
} from "~/lib/web/paths";
import { slotWindows } from "~/routes/draft/slot-days";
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

const windows = slotWindows([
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

// While the survey is open, the invitation that did not go out can be sent again.
const invitedOpen: GuestRow[] = invited.map((guest) => ({
  ...guest,
  invitations: guest.invitations.map((invitation) =>
    invitation.state === "failed" ? { ...invitation, resend: "erv" as const } : invitation,
  ),
}));

const base = {
  user: judge,
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  windows,
  absences: [],
};

const calendarPath = appointmentCalendarPath(id);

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
  "Banner „Die Terminanfrage ist aktiv …“ statt „Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben.“; Button „Termin auswählen“ statt „Zeitfenster überprüfen“; Anfrage-Link mit Button „Link zur Terminanfrage kopieren“ unter dem Banner statt im Banner (ohne JavaScript als Textfeld mit Kopier-Hinweis); Verhandlungsdaten untereinander statt zweispaltig; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte mit Spalten Person/Einladung, „Erneut senden“ bei nicht gesendeten Einladungen und „PDF für ERV“ statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster-Tabelle mit Wochentag im Datum und ohne Spalte „Aktionen“ (offene Frage an das Design); Seitenleiste mit zusätzlichem Punkt „Kalender“";

const confirmedDiffers =
  "Verhandlungsdaten untereinander statt zweispaltig, ohne „Termin am“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte mit Spalten Person/Einladung statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster-Tabelle mit Wochentag im Datum und ohne Spalte „Aktionen“ (offene Frage an das Design); Seitenleiste mit zusätzlichem Punkt „Kalender“";

const dateSelectedText =
  "Termin steht fest: Text nennt keine vorgeschlagenen Zeitfenster (bewusste Abweichung von Figma)";

export const overviewDetailEntry = kitchenSinkEntry<typeof route>({
  id: "terminanfrage",
  title: "Terminanfrage",
  path: "/overview/:appointmentId",
  figma: figma("2305-194496"),
  Component: OverviewDetail,
  states: {
    offen: {
      title: "Offen für Rückmeldungen",
      figma: figma("2829-131274"),
      status: { kind: "differs", reason: openDiffers },
      loaderData: { ...open, guests: invitedOpen },
    },
    "rueckmeldedatum-erreicht": {
      title: "Rückmeldedatum erreicht",
      figma: figma("2508-148669"),
      status: {
        kind: "differs",
        reason:
          "Warnung als Banner der Seite wie die anderen Zustände (Überschrift „Das Rückmeldedatum wurde erreicht.“ als Überschrift der Seite); Anfrage-Link mit Kopier-Button unter dem Banner (Figma zeigt ihn nicht); „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); „Zeitfenster überprüfen“ führt zu „Termin auswählen“; Verhandlungsdaten untereinander statt zweispaltig; Verfahrensbeteiligte mit Spalten Person/Einladung, „Erneut senden“ und „PDF für ERV“; Zeitfenster-Tabelle mit Wochentag im Datum und ohne Spalte „Aktionen“ (offene Frage an das Design)",
      },
      loaderData: { ...open, deadlineReached: true, guests: invitedOpen },
    },
    "offen-ohne-rueckmeldedatum": {
      title: "Offen, ohne Rückmeldedatum (Terminanfrage von vor dem Rückmeldedatum)",
      status: { kind: "needs-design" },
      loaderData: { ...open, responseDeadline: null, guests: invitedOpen },
    },
    "offen-eingeladen": {
      title: "Offen, Verfahrensbeteiligte ohne E-Mail-Adresse und SAFE-ID nicht eingeladen",
      status: { kind: "needs-design" },
      loaderData: {
        ...open,
        guests: notInvited.slice(0, 1).map((guest) => ({ ...guest, email: null })),
      },
    },
    "einladung-fehlgeschlagen": {
      title: "Erneut senden fehlgeschlagen",
      status: { kind: "needs-design" },
      loaderData: { ...open, guests: invitedOpen },
      actionData: { notSent: "Person A" },
    },
    abwesenheiten: {
      title: "Offen, mit geteilten Abwesenheiten",
      status: {
        kind: "needs-design",
        reason:
          "Vorläufig: Abschnitt „Abwesenheiten“ mit den Abwesenheiten je Person; Figma zeigt sie in der Spalte „Geteilte Angaben“ und auf der Seite der Person",
      },
      loaderData: {
        ...open,
        guests: invited,
        absences: [
          {
            participantId: "g1",
            name: "Person A",
            absences: ["22. Dezember 2099 bis 10. Januar 2100", "1. bis 7. Februar 2100"],
          },
          { participantId: "g3", name: "Guest C", absences: ["19. Februar 2100"] },
        ],
      },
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
        reason: `${confirmedDiffers}; ${dateSelectedText}`,
      },
      loaderData: confirmed,
    },
    "termin-vergangen": {
      title: "Termin vorbei",
      figma: figma("2327-67960"),
      status: {
        kind: "differs",
        reason:
          "Verhandlungsdaten untereinander statt zweispaltig, ohne „Termin am“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte mit Spalten Person/Einladung statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster-Tabelle mit Wochentag im Datum und ohne Spalte „Aktionen“ (offene Frage an das Design); Seitenleiste mit zusätzlichem Punkt „Kalender“",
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

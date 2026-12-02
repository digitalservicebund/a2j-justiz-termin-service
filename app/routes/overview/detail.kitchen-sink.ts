import { formatInstant } from "~/core/domain/time/format";
import { ervInvitationPdfPath, selectPath, surveyUrl } from "~/lib/web/paths";
import { groupSlotsByDay } from "~/routes/draft/slot-days";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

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

const base = { user: judge, aktenzeichen: "574 C 2/99", court: "Court X", days };

const open = {
  ...base,
  state: "open" as const,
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

export const overviewDetailEntry = kitchenSinkEntry<typeof route>({
  id: "terminumfrage",
  title: "Terminumfrage",
  path: "/overview/:appointmentId",
  figma: figma("2305-194496"),
  Component: OverviewDetail,
  states: {
    offen: {
      title: "Offen für Rückmeldungen",
      status: {
        kind: "differs",
        reason:
          "Banner „Die Terminumfrage ist aktiv …“ statt „Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben.“; Button „Termin auswählen“ statt „Zeitfenster überprüfen“; Umfrage-Link als Textfeld mit Kopier-Hinweis unter dem Banner statt Link und Button „Link zur Terminanfrage kopieren“ im Banner; Verhandlungsdaten untereinander statt zweispaltig, ohne „Rückmeldung spätestens am“; Verfahrensbeteiligte mit Spalten Person/Einladung/Einladen und Einladen-Buttons statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; ohne Aufklapper „Terminblocker im Kalender speichern“; Seitenleiste mit zusätzlichem Punkt „Kalender“; „Terminumfrage“ statt „Terminanfrage“ im Breadcrumb",
      },
      loaderData: { ...open, guests: notInvited },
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
      figma: figma("2327-69533"),
      status: {
        kind: "differs",
        reason:
          "Banner ohne „dem“ im Datum; Verhandlungsdaten untereinander statt zweispaltig, ohne „Termin am“ und „Rückmeldung spätestens am“; Verfahrensbeteiligte mit Spalten Person/Einladung statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; ohne Aufklapper „Termin im Kalender speichern“; Seitenleiste mit zusätzlichem Punkt „Kalender“; „Terminumfrage“ statt „Terminanfrage“ im Breadcrumb",
      },
      loaderData: {
        ...base,
        state: "confirmed",
        past: false,
        badge: describeStatus({ status: "confirmed", confirmedSlot: upcomingSlot }),
        termin: formatInstant(upcomingSlot.start),
        guests: invited,
      },
    },
    "termin-vergangen": {
      title: "Termin vorbei",
      figma: figma("2327-67960"),
      status: {
        kind: "differs",
        reason:
          "Verhandlungsdaten untereinander statt zweispaltig, ohne „Termin am“ und „Rückmeldung spätestens am“; Verfahrensbeteiligte mit Spalten Person/Einladung statt E-Mail-Adresse/Name/Geteilte Angaben/Aktionen; Zeitfenster nach Tag gruppiert statt Tabelle mit Aktionen; Seitenleiste mit zusätzlichem Punkt „Kalender“; „Terminumfrage“ statt „Terminanfrage“ im Breadcrumb",
      },
      loaderData: {
        ...base,
        state: "confirmed",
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

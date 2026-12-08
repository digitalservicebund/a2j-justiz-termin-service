import { formatInstant } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./created";
import CreateTerminCreated from "./created";
import { draftSlotInputs } from "./draft.kitchen-sink";
import { slotWindows } from "./slot-days";

const page = {
  user: judge,
  windows: slotWindows(draftSlotInputs),
  responseDeadline,
  surveyUrl:
    "http://localhost:3000/verhandlungstermin-finder/anfrage/kitchen-sink-token-0000000000000",
  calendarPath: "/overview/kitchen-sink-appointment/terminanfrage.ics",
  canInvite: true,
};

const guests = [
  {
    id: "p1",
    email: "person.a@example.com",
    safeId: null,
    name: "Person A",
    ervPdf: null,
    invitations: [],
  },
  {
    id: "p2",
    email: "person.b@example.com",
    safeId: null,
    name: "Person B",
    ervPdf: null,
    invitations: [
      {
        label: "Per E-Mail eingeladen",
        state: "sent" as const,
        at: formatInstant(new Date("2099-01-02T09:00:00Z")),
      },
    ],
  },
  {
    id: "p3",
    email: null,
    safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
    name: "Person C",
    ervPdf: "/overview/kitchen-sink-draft/verfahrensbeteiligte/p3/erv.pdf",
    invitations: [
      {
        label: "Per ERV: wird gesendet",
        state: "pending" as const,
        at: formatInstant(new Date("2099-01-02T09:05:00Z")),
      },
    ],
  },
  { id: "p4", email: null, safeId: null, name: "Guest D", ervPdf: null, invitations: [] },
];

// What both designed states have in common.
const common =
  "„Terminanfrage“ statt „Terminanfrage“; Seitenleiste mit zusätzlichem Punkt „Kalender“; Rückmeldedatum im Schritt 2 mit Wochentag, Jahr und „, 23:59 Uhr“ statt „am 30. November“; Zeitfenster-Tabelle mit Wochentag im Datum; Kopier-Button mit Kopier- statt Link-Symbol (ohne JavaScript Textfeld mit Kopier-Hinweis statt Link und Button); Schritt 3 ohne „oder das Rückmeldedatum erreicht wurde“, weil die App diese Benachrichtigung noch nicht verschickt";

// The app does not invite anyone by itself, so the banner cannot say that guests were invited by
// e-mail. The judge invites them from the list instead.
const withGuests =
  "Banner „Sie haben die Terminanfrage erstellt.“ ohne „… und drei Verfahrensbeteiligte wurden per E-Mail eingeladen“, weil die App nicht von selbst einlädt; dafür zusätzlich Abschnitt „Verfahrensbeteiligte“ mit Einladen-Buttons zwischen „Zur Übersicht“ und „Nächste Schritte“";

export const createdEntry = kitchenSinkEntry<typeof route>({
  id: "terminanfrage-erstellt",
  title: "Terminanfrage erstellt: Nächste Schritte",
  path: "/overview/:appointmentId/created",
  figma: figma("2305-184344"),
  Component: CreateTerminCreated,
  states: {
    "mit-beteiligten": {
      title: "Mit Verfahrensbeteiligten",
      figma: figma("2829-131252"),
      status: { kind: "differs", reason: `${withGuests}; ${common}` },
      loaderData: { ...page, guests },
    },
    "ohne-beteiligte": {
      title: "Ohne Verfahrensbeteiligte",
      figma: figma("2829-131273"),
      status: { kind: "differs", reason: common },
      loaderData: { ...page, guests: [] },
    },
    "nicht-gesendet": {
      title: "Fehler: Einladung nicht gesendet",
      status: { kind: "needs-design" },
      loaderData: { ...page, guests },
      actionData: { notSent: "Person A" },
    },
    "anfrage-geschlossen": {
      title: "Anfrage nicht mehr offen",
      status: { kind: "needs-design" },
      loaderData: { ...page, guests, canInvite: false },
    },
  },
});

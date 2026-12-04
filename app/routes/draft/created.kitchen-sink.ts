import { formatInstant } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./created";
import CreateTerminCreated from "./created";
import { draftSlotInputs } from "./draft.kitchen-sink";
import { groupSlotsByDay } from "./slot-days";

const page = {
  user: judge,
  days: groupSlotsByDay(draftSlotInputs),
  surveyUrl:
    "http://localhost:3000/verhandlungstermin-finder/umfrage/kitchen-sink-token-0000000000000",
  calendarPath: "/overview/kitchen-sink-appointment/terminumfrage.ics",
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

const common =
  "Erfolgsmeldung grün statt blau, über die ganze Breite, mit Buttons „Nächste Schritte“ und „Zu den Terminumfragen“ statt Link „Zur Übersicht“; ohne Seitenleiste; Schritte in anderer Reihenfolge und mit anderen Texten (6 statt 4 Schritte); Zeitfenster als Liste je Tag statt Tabelle, ohne Rückmeldedatum; Gästeliste mit Einladen-Buttons statt Hinweis auf E-Mail-Einladung; Link als Eingabefeld statt Link mit Kopier-Button; Schritttexte noch nicht an Figma angepasst, daher steht „Terminblocker im Kalender speichern“ im Schritt „Halten Sie sich die vorgeschlagenen Zeitfenster frei“ (hier Schritt 1, in Figma Schritt 2)";

export const createdEntry = kitchenSinkEntry<typeof route>({
  id: "terminumfrage-erstellt",
  title: "Terminumfrage erstellt: Nächste Schritte",
  path: "/overview/:appointmentId/created",
  figma: figma("2305-184344"),
  Component: CreateTerminCreated,
  states: {
    "mit-beteiligten": {
      title: "Mit Verfahrensbeteiligten",
      figma: figma("2829-131252"),
      status: { kind: "differs", reason: common },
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
    "umfrage-geschlossen": {
      title: "Umfrage nicht mehr offen",
      status: { kind: "needs-design" },
      loaderData: { ...page, guests, canInvite: false },
    },
  },
});

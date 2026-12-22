import { dayFromWire } from "~/core/domain/time/wire";
import { appointmentPath, draftPath } from "~/lib/web/paths";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./overview";
import Overview from "./overview";
import { describeStatus } from "./status";

const query = { sort: "status", filter: "none" } as const;

const upcomingSlot = {
  start: Temporal.Instant.from("2099-11-09T14:30:00Z"),
  end: Temporal.Instant.from("2099-11-09T16:00:00Z"),
};
const pastSlot = {
  start: Temporal.Instant.from("2001-11-12T12:30:00Z"),
  end: Temporal.Instant.from("2001-11-12T14:00:00Z"),
};

const open = {
  id: "b",
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  href: appointmentPath("b"),
  badge: describeStatus({ status: "open", confirmedSlot: null, responses: 0 }),
};

// Open, and everyone the judge invited has answered.
const allAnswered = {
  id: "d",
  aktenzeichen: "574 C 4/99",
  court: null,
  href: appointmentPath("d"),
  badge: describeStatus({ status: "open", confirmedSlot: null, responses: 3, allAnswered: true }),
};

// Open, with the Rückmeldedatum over: shown from 00:00 on the day after it.
const deadlineReached = {
  id: "f",
  aktenzeichen: "574 C 6/99",
  court: "Court X",
  href: appointmentPath("f"),
  badge: describeStatus(
    { status: "open", confirmedSlot: null, responseDeadline: dayFromWire(responseDeadline) },
    Temporal.Instant.from("2099-01-12T23:00:00Z"),
  ),
};

const upcoming = {
  id: "c",
  aktenzeichen: "574 C 3/99",
  court: "Court Y",
  href: appointmentPath("c"),
  badge: describeStatus({ status: "confirmed", confirmedSlot: upcomingSlot }),
};

// In the order "Sortieren: Status" puts them, as in the design.
const entries = [
  allAnswered,
  deadlineReached,
  open,
  upcoming,
  {
    id: "a",
    aktenzeichen: "Ohne Aktenzeichen",
    court: null,
    href: draftPath("a"),
    badge: describeStatus({ status: "draft", confirmedSlot: null }),
  },
  {
    id: "e",
    aktenzeichen: "574 C 5/99",
    court: "Court Z",
    href: appointmentPath("e"),
    badge: describeStatus({ status: "confirmed", confirmedSlot: pastSlot }),
  },
];

// Differences that every state of the page shares.
const common = "Seitenleiste mit zusätzlichem Punkt „Kalender“";

export const overviewEntry = kitchenSinkEntry<typeof route>({
  id: "uebersicht",
  title: "Übersicht",
  path: "/overview",
  figma: figma("1940-136254"),
  Component: Overview,
  states: {
    liste: {
      title: "Terminanfragen in allen Status",
      status: {
        kind: "differs",
        reason: `Gericht unter dem Aktenzeichen; nur Aktion „Öffnen“, ohne „Kalender“ und „Link kopieren“; ${common}`,
      },
      loaderData: { user: judge, query, hasAppointments: true, entries },
    },
    leer: {
      title: "Noch keine Terminanfrage",
      figma: figma("2632-75209"),
      status: {
        kind: "differs",
        reason: `Ohne Sortieren, Filter und leere Tabelle, solange es keine Terminanfrage gibt (wie bei den Tabellen der Terminanfrage und der Administration); ${common}`,
      },
      loaderData: { user: judge, query, hasAppointments: false, entries: [] },
    },
    offen: {
      title: "Eine offene Terminanfrage",
      figma: figma("2632-84069"),
      status: {
        kind: "differs",
        reason: `Gericht unter dem Aktenzeichen; nur Aktion „Öffnen“, ohne „Kalender“ und „Link kopieren“; ${common}`,
      },
      loaderData: { user: judge, query, hasAppointments: true, entries: [open] },
    },
    "alle-geantwortet": {
      title: "Alle haben ihre Verfügbarkeiten angegeben",
      figma: figma("2637-189192"),
      status: {
        kind: "differs",
        reason: `Gericht unter dem Aktenzeichen; nur Aktion „Öffnen“, ohne „Kalender“ und „Link kopieren“; ${common}`,
      },
      loaderData: { user: judge, query, hasAppointments: true, entries: [allAnswered] },
    },
    "rueckmeldedatum-erreicht": {
      title: "Rückmeldedatum erreicht",
      figma: figma("2637-189191"),
      status: {
        kind: "differs",
        reason: `Gericht unter dem Aktenzeichen; nur Aktion „Öffnen“, ohne „Kalender“ und „Link kopieren“; ${common}`,
      },
      loaderData: { user: judge, query, hasAppointments: true, entries: [deadlineReached] },
    },
    "termin-bevorstehend": {
      title: "Ein bevorstehender Termin",
      figma: figma("2637-209299"),
      status: {
        kind: "differs",
        reason: `Gericht unter dem Aktenzeichen; Breadcrumb „Übersicht“ (Figma zeigt „Auswahl des Termins“); ${common}`,
      },
      loaderData: { user: judge, query, hasAppointments: true, entries: [upcoming] },
    },
    "filter-leer": {
      title: "Keine Terminanfrage für den Filter",
      status: {
        kind: "needs-design",
        reason:
          "Sortieren und Filter bleiben, damit sich der Filter ändern lässt; ein Satz statt der leeren Tabelle",
      },
      loaderData: {
        user: judge,
        query: { ...query, filter: "past" },
        hasAppointments: true,
        entries: [],
      },
    },
  },
});

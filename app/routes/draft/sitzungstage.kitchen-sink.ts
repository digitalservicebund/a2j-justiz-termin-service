import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import {
  dayOption,
  groupProposals,
  proposeSitzungstage,
  type ProposedDay,
} from "./sitzungstag-proposals";
import type * as route from "./sitzungstage";
import CreateTerminSitzungstage, { sitzungstageMessages } from "./sitzungstage";

// The sample of the design: today is Tuesday 15 December 2026, and Tuesday and Thursday are the
// judge's Sitzungstage with the general hours.
const today = Temporal.PlainDate.from("2026-12-15");
const time = Temporal.PlainTime.from;
const days = proposeSitzungstage(
  {
    hours: { start: time("09:00"), end: time("15:00") },
    sitzungstage: [
      { weekday: 2, hours: null },
      { weekday: 4, hours: null },
    ],
  },
  today,
);
const groups = groupProposals(days, today);

// Thursday 17 December 2026 already has a time slot; Fronleichnam may be a holiday at a court in
// Sachsen.
const added = (day: Temporal.PlainDate) =>
  day.toString() === "2026-12-17" ? ["09:00 bis 12:00"] : [];
const holiday = (day: Temporal.PlainDate) =>
  day.toString() === "2027-05-27" ? { name: "Fronleichnam", certain: false } : undefined;
const toOptions = (group: { key: string; label: string; days: ProposedDay[] }) => ({
  key: group.key,
  label: group.label,
  days: group.days.map(({ day }) => dayOption(day, { holiday: holiday(day), added: added(day) })),
});

const page = {
  user: judge,
  cancelHref: "/overview/new?entwurf=kitchen-sink-draft",
  open: groups.open.map(toOptions),
  folded: groups.folded.map(({ key, label, months }) => ({
    key,
    label,
    months: months.map(toOptions),
  })),
};

const differs =
  "Die ersten sechs Monate offen, dann ein Akkordeon für den Rest des Jahres und eines für das ganze nächste Jahr („2028“), darin eine Überschrift je Monat; der Wochentag steht hinter dem Datum („15. Dezember 2026, Dienstag“), das Design nennt ihn noch davor; kein Tag ist vorausgewählt, obwohl der Text das sagt; Ein Tag mit Zeitfenster nennt es in Klammern; Feiertage stehen in Klammern hinter dem Datum, Schulferien fehlen noch (keine Daten)";

export const sitzungstageEntry = kitchenSinkEntry<typeof route>({
  id: "zeitfenster-aus-sitzungstagen",
  title: "Terminanfrage erstellen: Zeitfenster aus Sitzungstagen",
  path: "/overview/:appointmentId/zeitfenster/sitzungstage",
  figma: figma("3157-317183"),
  Component: CreateTerminSitzungstage,
  states: {
    standard: {
      title: "Sitzungstage bis Ende des nächsten Jahres",
      status: { kind: "differs", reason: differs },
      loaderData: page,
    },
    "keiner-gewaehlt": {
      title: "Fehler: Kein Tag gewählt",
      status: { kind: "needs-design", reason: "Die Fehlermeldung steht noch nicht im Design" },
      loaderData: page,
      actionData: { picked: [], error: sitzungstageMessages.none },
    },
    "vor-rueckmeldedatum": {
      title: "Warnung: Tag vor dem Ende des Rückmeldedatums",
      status: {
        kind: "needs-design",
        reason:
          "Warnung wie auf der Seite eines Zeitfensters; die Schaltfläche heißt danach „Trotzdem speichern“. Feiertage werden nicht gewarnt, die Beschriftung des Tags nennt sie schon",
      },
      loaderData: page,
      actionData: {
        picked: ["2026-12-17"],
        warnings: [
          {
            day: "2026-12-17",
            text: "Der 17. Dezember 2026 liegt vor dem Ende des Rückmeldedatums. Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet.",
          },
        ],
        acknowledgement: "2026-12-17",
      },
    },
  },
});

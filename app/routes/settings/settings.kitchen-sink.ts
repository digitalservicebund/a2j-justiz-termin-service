import type { SitzungstagTimes } from "~/core/domain/sitzungstag";
import { formatIsoWeekday, formatTimeOfDay } from "~/core/domain/time/format";
import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./settings";
import Settings from "./settings";

// Fake courts, so the dropdown shows no real court names.
const courtGroups = [
  {
    label: "Bundesland X",
    courts: [
      { code: "X1001", name: "Court X" },
      { code: "X1002", name: "Court Y" },
    ],
  },
  { label: "Bundesland Z", courts: [{ code: "Z1001", name: "Court Z" }] },
];

// The rows as the loader builds them.
const row = (id: string, { weekday, start, end }: SitzungstagTimes) => ({
  id,
  weekday: formatIsoWeekday(weekday),
  times: `${formatTimeOfDay(start)} bis ${formatTimeOfDay(end)}`,
});

const empty = {
  user: judge,
  defaultCourt: null,
  courtGroups,
  saved: false,
  pilotFeatures: [],
  pilotSaved: false,
  rows: [],
};

const filled = {
  ...empty,
  defaultCourt: "X1001",
  pilotFeatures: ["native-date-time" as const],
  rows: [
    row("s1", { weekday: 2, start: 8 * 60 + 30, end: 16 * 60 }),
    row("s2", { weekday: 4, start: 10 * 60, end: 15 * 60 + 30 }),
  ],
};

const reason =
  "Überschrift „Verhandlungszeiten und Sitzungstage“ und Einleitungstext fehlen; zusätzliche Abschnitte „Standardgericht“ und „Pilotfunktionen“ mit eigenem „Speichern“; keine allgemeinen Verhandlungszeiten (Stunde/Minute) über der Tabelle; Spalte „Reguläre Verhandlungszeiten“ statt „Abweichende Verhandlungszeiten“; Button „Sitzungstag hinzufügen“ unter statt über der Tabelle; Überschrift „Sitzungstage und reguläre Verhandlungszeiten“ statt „Sitzungstage - Optional“";

export const settingsEntry = kitchenSinkEntry<typeof route>({
  id: "einstellungen",
  title: "Einstellungen",
  path: "/einstellungen",
  figma: figma("2814-167720"),
  Component: Settings,
  states: {
    leer: {
      title: "Ohne Sitzungstage",
      figma: figma("2649-213329"),
      status: { kind: "differs", reason },
      loaderData: empty,
    },
    ausgefuellt: {
      title: "Mit Sitzungstagen und Standardgericht",
      status: { kind: "differs", reason },
      loaderData: filled,
    },
    "gericht-gespeichert": {
      title: "Standardgericht gespeichert",
      status: { kind: "needs-design" },
      loaderData: { ...filled, saved: true },
    },
    "gericht-ungueltig": {
      title: "Standardgericht ungültig",
      status: { kind: "needs-design" },
      loaderData: filled,
      actionData: { courtCode: "X9999", error: courtMessages.invalid },
    },
    "pilotfunktionen-gespeichert": {
      title: "Pilotfunktionen gespeichert",
      status: { kind: "needs-design" },
      loaderData: { ...filled, pilotSaved: true },
    },
  },
});

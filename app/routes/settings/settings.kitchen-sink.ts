import { responseWorkingDaysMessage } from "~/core/domain/response-deadline";
import type { SitzungstagTimes } from "~/core/domain/sitzungstag";
import { formatIsoWeekday, formatTimeOfDay } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./settings";
import Settings from "./settings";

// The rows as the loader builds them.
const row = (id: string, { weekday, start, end }: SitzungstagTimes) => ({
  id,
  weekday: formatIsoWeekday(weekday),
  times: `${formatTimeOfDay(start)} bis ${formatTimeOfDay(end)}`,
});

const empty = {
  user: judge,
  court: null,
  pilotFeatures: [],
  pilotSaved: false,
  notifications: { onFinished: true, onEachAnswer: false, onDeadlineReached: true },
  notificationsSaved: false,
  responseWorkingDays: 5,
  responseWorkingDaysSaved: false,
  rows: [],
};

const filled = {
  ...empty,
  court: "Court X",
  pilotFeatures: ["native-date-time" as const],
  rows: [
    row("s1", { weekday: 2, start: 8 * 60 + 30, end: 16 * 60 }),
    row("s2", { weekday: 4, start: 10 * 60, end: 15 * 60 + 30 }),
  ],
};

const reason =
  "Überschrift „Verhandlungszeiten und Sitzungstage“ und Einleitungstext fehlen; zusätzliche Abschnitte „Gericht“ (nur Anzeige), „Rückmeldedatum“, „E-Mail-Benachrichtigungen“ und „Pilotfunktionen“ mit eigenem „Speichern“; keine allgemeinen Verhandlungszeiten (Stunde/Minute) über der Tabelle; Spalte „Reguläre Verhandlungszeiten“ statt „Abweichende Verhandlungszeiten“; Button „Sitzungstag hinzufügen“ unter statt über der Tabelle; Überschrift „Sitzungstage und reguläre Verhandlungszeiten“ statt „Sitzungstage - Optional“";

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
      title: "Mit Sitzungstagen und Gericht",
      status: { kind: "differs", reason },
      loaderData: filled,
    },
    "ohne-gericht": {
      title: "Kein Gericht zugeordnet",
      status: { kind: "needs-design" },
      loaderData: { ...filled, court: null },
    },
    "pilotfunktionen-gespeichert": {
      title: "Pilotfunktionen gespeichert",
      status: { kind: "needs-design" },
      loaderData: { ...filled, pilotSaved: true },
    },
    benachrichtigungen: {
      title: "E-Mail-Benachrichtigungen: Voreinstellung",
      status: { kind: "needs-design" },
      loaderData: filled,
    },
    "benachrichtigungen-gespeichert": {
      title: "E-Mail-Benachrichtigungen gespeichert",
      status: { kind: "needs-design" },
      loaderData: { ...filled, notificationsSaved: true },
    },
    "benachrichtigungen-aus": {
      title: "E-Mail-Benachrichtigungen: alle aus",
      status: { kind: "needs-design" },
      loaderData: {
        ...filled,
        notifications: { onFinished: false, onEachAnswer: false, onDeadlineReached: false },
        notificationsSaved: true,
      },
    },
    rueckmeldedatum: {
      title: "Rückmeldedatum: Voreinstellung",
      // Figma designs the number for the "Einrichtung" wizard, which the app does not have yet.
      figma: figma("2973-140921"),
      status: {
        kind: "differs",
        reason:
          "In den Einstellungen statt im Assistenten „Einrichtung“; „Gewünschte Rückmeldung in Werktagen“ statt „in Tagen“: Wochenenden und Feiertage am Gericht zählen nicht mit; Zahlenfeld ohne Buttons „−“ und „+“ (die Seite funktioniert ohne JavaScript); eigener Einleitungstext statt des Textes zu Erinnerungen und Benachrichtigungen, die noch nicht verschickt werden; Voreinstellung 5",
      },
      loaderData: filled,
    },
    "rueckmeldedatum-gespeichert": {
      title: "Rückmeldedatum gespeichert",
      status: { kind: "needs-design" },
      loaderData: { ...filled, responseWorkingDays: 10, responseWorkingDaysSaved: true },
    },
    "rueckmeldedatum-fehler": {
      title: "Rückmeldedatum: ungültige Zahl",
      figma: figma("2973-140921"),
      status: { kind: "needs-design", reason: "Figma zeigt keinen Fehler für das Feld" },
      loaderData: filled,
      actionData: { responseWorkingDays: { value: "61", problem: responseWorkingDaysMessage } },
    },
  },
});

import { responseWorkingDaysMessage } from "~/core/domain/response-deadline";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import { toSitzungstagRow } from "./hearing-schedule";
import { emptyHours, messages, toHoursInput } from "./schema";
import type * as route from "./settings";
import Settings from "./settings";

const empty = {
  user: judge,
  hours: emptyHours,
  hoursSaved: false,
  notifications: { onFinished: true, onEachAnswer: false, onDeadlineReached: true },
  notificationsSaved: false,
  responseWorkingDays: 3,
  responseWorkingDaysSaved: false,
  rows: [],
};

const filled = {
  ...empty,
  hours: toHoursInput({
    start: Temporal.PlainTime.from("08:30"),
    end: Temporal.PlainTime.from("16:00"),
  }),
  rows: [
    toSitzungstagRow({ id: "s1", weekday: 2, hours: null }),
    toSitzungstagRow({
      id: "s2",
      weekday: 4,
      hours: { start: Temporal.PlainTime.from("10:00"), end: Temporal.PlainTime.from("15:30") },
    }),
  ],
};

// What the page has that the design leaves out. The sections other than the Verhandlungszeiten
// and Sitzungstage are the app's own.
const reason =
  "„Speichern“ unter den Verhandlungszeiten, da die Seite ohne JavaScript funktioniert; zusätzliche Abschnitte „Rückmeldedatum“ und „E-Mail-Benachrichtigungen“ mit eigenem „Speichern“; Uhrzeitfelder des Browsers „Beginn“ und „Ende“ statt Stunde und Minute";

export const settingsEntry = kitchenSinkEntry<typeof route>({
  id: "einstellungen",
  title: "Einstellungen",
  path: "/einstellungen",
  figma: figma("2814-167720"),
  Component: Settings,
  states: {
    leer: {
      title: "Ohne Verhandlungszeiten und Sitzungstage",
      figma: figma("2649-213329"),
      status: {
        kind: "differs",
        reason: `Leere Liste als grauer Block ohne Tabellenkopf; ${reason}`,
      },
      loaderData: empty,
    },
    ausgefuellt: {
      title: "Mit Verhandlungszeiten und Sitzungstagen",
      status: { kind: "differs", reason },
      loaderData: filled,
    },
    "verhandlungszeiten-gespeichert": {
      title: "Verhandlungszeiten gespeichert",
      status: { kind: "needs-design" },
      loaderData: { ...filled, hoursSaved: true },
    },
    "verhandlungszeiten-fehler": {
      title: "Verhandlungszeiten: Endzeit vor Startzeit",
      status: {
        kind: "needs-design",
        reason:
          "Fehlerdarstellung wie im Formular eines Sitzungstags (Figma 2814-165848); eigener Text „Die Endzeit muss nach der Startzeit liegen.“",
      },
      loaderData: filled,
      actionData: {
        hours: {
          values: { startHour: "16", startMinute: "00", endHour: "08", endMinute: "30" },
          errors: { range: messages.range },
        },
      },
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
      // Figma designs the number stepper for the setup (Einrichtung).
      figma: figma("2973-140921"),
      status: {
        kind: "differs",
        reason:
          "In den Einstellungen mit eigenem „Speichern“; „Gewünschte Rückmeldung in Arbeitstagen (Montag bis Freitag)“ statt „in Tagen“: Wochenenden und Feiertage am Gericht zählen nicht mit; Buttons „−“ und „+“ erst mit JavaScript, ohne ist es ein Zahlenfeld; nur der Satz zur Erinnerung der Verfahrensbeteiligten, weil die Benachrichtigungen an die Richterin oder den Richter von den Einstellungen auf derselben Seite abhängen; zusätzlicher Absatz, wie das vorgeschlagene Datum berechnet wird",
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

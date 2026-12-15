import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import { slotInput } from "./draft.kitchen-sink";
import { emptySlot, messages } from "./schema";
import type * as route from "./slot";
import CreateTerminSlot from "./slot";
import { slotWarnings, type SlotHoliday } from "./slot-warnings";

// The pilot feature "min-duration" is off for everyone, so a new Terminanfrage has no Mindestdauer.
const page = {
  user: judge,
  cancelHref: "/overview/new?entwurf=kitchen-sink-draft",
  minDurationMinutes: null,
};
const add = { ...page, isNew: true, values: emptySlot };

// The sample of the design: 25 December 2026, a Friday and a nationwide holiday, 08:00 to 17:00,
// for a judge whose Sitzungstage are Tuesday and Thursday.
const christmas = Temporal.PlainDate.from("2026-12-25");
const weihnachtstag: SlotHoliday = { name: "1. Weihnachtstag", certain: true, nationwide: true };
const tuesdayAndThursday = [
  { weekday: 2, hours: null },
  { weekday: 4, hours: null },
] as const;
// What the page shows after the first "Speichern" of a slot from 08:00 to 17:00 on the day.
const warned = (day: Temporal.PlainDate, warnings: string[]) => ({
  values: slotInput(day.toString(), "08:00", "17:00"),
  errors: {},
  warnings,
  acknowledgement: `${day.toString()}T08:00/17:00`,
});

// The heading and the inputs differ in every state.
const common =
  "Überschrift „Geben Sie Ihr verfügbares Zeitfenster an“ statt „Geben Sie ein Zeitfenster an“; Datum und Uhrzeit als native Eingabefelder statt getrennter Felder für Tag, Monat, Jahr, Stunde und Minute; Beschriftungen „Beginn“ und „Ende“; Uhrzeit nicht „Optional“; Fehler ohne roten Balken links";

const warningDiffers = `${common}; der Feiertag heißt in unseren Daten „1. Weihnachtstag“ statt „1. Weihnachtsfeiertag“; keine Hinweise auf Abwesenheiten von Beteiligten und Schulferien (offene Fragen an das Design)`;

export const slotEntry = kitchenSinkEntry<typeof route>({
  id: "zeitfenster",
  title: "Terminanfrage erstellen: Zeitfenster",
  path: "/overview/:appointmentId/zeitfenster/:slotId",
  figma: figma("2486-251206"),
  Component: CreateTerminSlot,
  states: {
    neu: {
      title: "Neues Zeitfenster",
      status: { kind: "differs", reason: common },
      loaderData: add,
    },
    verhandlungszeiten: {
      title: "Neues Zeitfenster, Uhrzeit aus den Verhandlungszeiten",
      status: {
        kind: "differs",
        reason: `${common}; Beginn und Ende sind mit den allgemeinen Verhandlungszeiten der Richterin oder des Richters vorbelegt, das Datum bleibt leer`,
      },
      loaderData: {
        ...add,
        values: { ...slotInput("", "08:30", "16:00"), day: "", month: "", year: "" },
      },
    },
    "warnung-feiertag": {
      title: "Warnung: Feiertag",
      figma: figma("2981-83488"),
      status: { kind: "differs", reason: warningDiffers },
      loaderData: add,
      actionData: warned(
        christmas,
        slotWarnings(christmas, { holiday: weihnachtstag, sitzungstage: [] }),
      ),
    },
    "warnung-kein-sitzungstag": {
      title: "Warnung: Kein Sitzungstag",
      figma: figma("2981-83488"),
      status: { kind: "differs", reason: warningDiffers },
      loaderData: add,
      actionData: warned(
        Temporal.PlainDate.from("2026-12-28"),
        slotWarnings(Temporal.PlainDate.from("2026-12-28"), {
          holiday: undefined,
          sitzungstage: tuesdayAndThursday,
        }),
      ),
    },
    "warnung-beide": {
      title: "Warnung: Feiertag und kein Sitzungstag",
      figma: figma("2981-83488"),
      status: { kind: "differs", reason: warningDiffers },
      loaderData: add,
      actionData: warned(
        christmas,
        slotWarnings(christmas, { holiday: weihnachtstag, sitzungstage: tuesdayAndThursday }),
      ),
    },
    aendern: {
      title: "Zeitfenster ändern",
      status: { kind: "needs-design" },
      loaderData: {
        ...page,
        isNew: false,
        values: slotInput("2099-01-14", "10:00", "14:00"),
      },
    },
    "alle-ungueltig": {
      title: "Fehler: Alle Angaben ungültig",
      figma: figma("2486-251207"),
      status: {
        kind: "differs",
        reason: `${common}; drei einzelne Fehlermeldungen statt einer gemeinsamen „Geben Sie ein gültiges Datum, Startzeit und Endzeit an.“`,
      },
      loaderData: add,
      actionData: {
        values: emptySlot,
        errors: { date: messages.date, start: messages.start, end: messages.end },
      },
    },
    "teilweise-ungueltig": {
      title: "Fehler: Datum ungültig, Ende vor Beginn",
      figma: figma("2570-119676"),
      status: {
        kind: "differs",
        reason: `${common}; zwei einzelne Fehlermeldungen statt einer gemeinsamen Zeile`,
      },
      loaderData: add,
      actionData: {
        values: slotInput("2099-12-34", "09:00", "08:00"),
        errors: { date: messages.date, range: messages.range },
      },
    },
    vergangenheit: {
      title: "Fehler: Datum in der Vergangenheit",
      figma: figma("2570-120171"),
      status: { kind: "differs", reason: common },
      loaderData: add,
      actionData: {
        values: slotInput("2004-10-27", "09:00", "12:00"),
        errors: { date: messages.pastDate },
      },
    },
    ueberschneidung: {
      title: "Fehler: Überschneidung",
      figma: figma("2570-101501"),
      status: { kind: "differs", reason: common },
      loaderData: add,
      actionData: {
        values: slotInput("2099-01-14", "10:00", "12:00"),
        errors: { overlap: messages.overlapWith("am 14. Januar 2099, 10:00 bis 14:00") },
      },
    },
    "zu-kurz": {
      title:
        "Fehler: Kürzer als die Mindestdauer (nur bei einer früher gespeicherten Mindestdauer)",
      status: {
        kind: "needs-design",
        reason:
          "Die Mindestdauer ist eine Pilotfunktion, die im Code ausgeschaltet ist: Nur eine Terminanfrage, die sie schon hat, zeigt den Hinweis „Mindestdauer der Verhandlung“ und prüft sie",
      },
      loaderData: { ...add, minDurationMinutes: 30 },
      actionData: {
        values: slotInput("2099-01-14", "10:00", "10:15"),
        errors: { range: messages.tooShort(30) },
      },
    },
    zeitumstellung: {
      title: "Fehler: Uhrzeit fällt in die Zeitumstellung",
      status: { kind: "needs-design" },
      loaderData: add,
      actionData: {
        values: slotInput("2099-03-29", "02:30", "04:00"),
        errors: { start: messages.skippedTime },
      },
    },
    "zu-viele": {
      title: "Fehler: Höchstzahl erreicht",
      status: { kind: "needs-design" },
      loaderData: add,
      actionData: {
        values: slotInput("2099-01-14", "10:00", "12:00"),
        errors: { overlap: messages.tooManySlots },
      },
    },
  },
});

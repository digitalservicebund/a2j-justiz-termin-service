import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import { slotInput } from "./draft.kitchen-sink";
import { emptySlot, messages } from "./schema";
import type * as route from "./slot";
import CreateTerminSlot from "./slot";

const page = {
  user: judge,
  cancelHref: "/overview/new?entwurf=kitchen-sink-draft",
  minDurationMinutes: 30,
};
const add = { ...page, isNew: true, values: emptySlot };

// The heading and the hint on the minimum duration differ in every state.
const common =
  "Überschrift „Geben Sie Ihr verfügbares Zeitfenster an“ statt „Geben Sie ein Zeitfenster an“; zusätzlicher Hinweis „Mindestdauer der Verhandlung“; Datum und Uhrzeit als native Eingabefelder statt getrennter Felder für Tag, Monat, Jahr, Stunde und Minute; Beschriftungen „Beginn“ und „Ende“; Uhrzeit nicht „Optional“; Fehler ohne roten Balken links";

export const slotEntry = kitchenSinkEntry<typeof route>({
  id: "zeitfenster",
  title: "Terminumfrage erstellen: Zeitfenster",
  path: "/overview/:appointmentId/zeitfenster/:slotId",
  figma: figma("2486-251206"),
  Component: CreateTerminSlot,
  states: {
    neu: {
      title: "Neues Zeitfenster",
      status: { kind: "differs", reason: common },
      loaderData: add,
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
      title: "Fehler: Kürzer als die Mindestdauer",
      status: { kind: "needs-design" },
      loaderData: add,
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

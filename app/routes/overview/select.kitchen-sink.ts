import { windowKey, type SlotWindow } from "~/core/domain/availability";
import { formatRangeLong, formatTime } from "~/core/domain/time/format";
import { formatMinutes } from "~/routes/draft/schema";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./select";
import OverviewSelect from "./select";
import { emptyValues, messages } from "./select.schema";

const remaining: SlotWindow[] = [
  { slotId: "s1", start: new Date("2099-11-09T09:00:00Z"), end: new Date("2099-11-09T13:00:00Z") },
  { slotId: "s2", start: new Date("2099-11-11T14:30:00Z"), end: new Date("2099-11-11T16:00:00Z") },
];

const windows = remaining.map((window) => ({
  key: windowKey(window),
  label: formatRangeLong(window),
}));

const [first] = remaining as [SlotWindow, ...SlotWindow[]];
const firstKey = windowKey(first);

const base = {
  user: judge,
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  windows,
};

export const overviewSelectEntry = kitchenSinkEntry<typeof route>({
  id: "termin-auswaehlen",
  title: "Termin auswählen",
  path: "/overview/:appointmentId/select",
  figma: figma("2637-206407"),
  Component: OverviewSelect,
  states: {
    leer: {
      title: "Noch nichts gewählt",
      status: {
        kind: "differs",
        reason:
          "Ein Feld „Uhrzeit“ statt „Stunde“ und „Minute“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Breadcrumb mit „Übersicht“",
      },
      loaderData: { ...base, values: emptyValues },
    },
    "keine-eingabe": {
      title: "Fehler: nichts gewählt",
      figma: figma("2230-164878"),
      status: {
        kind: "differs",
        reason:
          "Nur Fehler am Zeitfenster, Startzeit ohne Fehler (die Prüfung hält beim ersten Fehler an); Ein Feld „Uhrzeit“ statt „Stunde“ und „Minute“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Breadcrumb mit „Übersicht“",
      },
      loaderData: { ...base, values: emptyValues },
      actionData: { values: emptyValues, errors: { slot: messages.slot } },
    },
    "startzeit-ungueltig": {
      title: "Fehler: Startzeit ungültig",
      status: { kind: "needs-design" },
      loaderData: { ...base, values: emptyValues },
      actionData: {
        values: { slot: firstKey, hour: "", minute: "" },
        errors: { start: messages.start },
      },
    },
    "startzeit-ausserhalb": {
      title: "Fehler: Startzeit außerhalb des Zeitfensters",
      figma: figma("2230-165411"),
      status: {
        kind: "differs",
        reason:
          "Fehlertext „Die Startzeit muss zwischen 10:00 und 14:00 liegen.“ statt „Wählen Sie eine Startzeit innerhalb des oben gewählten Zeitfensters.“; Ein Feld „Uhrzeit“ statt „Stunde“ und „Minute“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Breadcrumb mit „Übersicht“",
      },
      loaderData: { ...base, values: emptyValues },
      actionData: {
        values: { slot: firstKey, hour: "15", minute: "00" },
        errors: { start: messages.outside(formatTime(first.start), formatTime(first.end)) },
      },
    },
    "zu-kurz": {
      title: "Fehler: Termin zu kurz",
      status: { kind: "needs-design" },
      loaderData: { ...base, values: emptyValues },
      actionData: {
        values: { slot: firstKey, hour: "12", minute: "30" },
        errors: { start: messages.tooShort("12:00", formatMinutes(120)) },
      },
    },
    zeitumstellung: {
      title: "Fehler: Uhrzeit bei Zeitumstellung",
      status: { kind: "needs-design" },
      loaderData: { ...base, values: emptyValues },
      actionData: {
        values: { slot: firstKey, hour: "02", minute: "30" },
        errors: { start: messages.notExactlyOnce },
      },
    },
    "kein-zeitfenster": {
      title: "Kein Zeitfenster übrig",
      status: { kind: "needs-design" },
      loaderData: { ...base, windows: [], values: emptyValues },
    },
  },
});

import { windowKey } from "~/core/domain/availability";
import { formatMinutes } from "~/routes/draft/schema";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma } from "~/routes/kitchen-sink/fixtures";

import { describeWindow } from "./answers";
import { appointment, judge, slots } from "./answers.kitchen-sink-fixtures";
import { messages } from "./select.schema";
import type * as route from "./select.start";
import StartTime from "./select.start";

const [first] = slots as [(typeof slots)[number]];
const key = windowKey({ slotId: first.id, ...first });

const base = {
  user: judge,
  appointment,
  window: describeWindow(first),
  hint: messages.hint("10:00", "14:00"),
  values: { slot: key, hour: "10", minute: "00" },
  hidden: `fenster=${key}`,
  overviewSearch: "",
};

const differs = [
  "Zeitfenster im üblichen Format „Montag, 9. November 2099“ und „10:00 bis 14:00“",
  "Ein Feld „Uhrzeit“ statt „Stunde“ und „Minute“",
  "Hinweis „Startzeit zwischen …“",
  "Breadcrumb „Übersicht › Terminanfrage › Zeitfenster überprüfen“",
  deadlineDiffers,
];

const failed = (hour: string, minute: string, start: string) => ({
  values: { slot: key, hour, minute },
  errors: { start },
});

export const startTimeEntry = kitchenSinkEntry<typeof route>({
  id: "startzeit",
  title: "Startzeit auswählen",
  path: "/overview/:appointmentId/select/startzeit",
  figma: figma("2669-176765"),
  Component: StartTime,
  states: {
    standard: {
      title: "Vorausgefüllt mit dem Beginn",
      status: { kind: "differs", reason: differs.join("; ") },
      loaderData: base,
    },
    mindestdauer: {
      title: "Mit Mindestdauer",
      status: {
        kind: "needs-design",
        reason: "Die späteste Startzeit lässt die Mindestdauer bis zum Ende übrig",
      },
      loaderData: {
        ...base,
        hint: messages.hint("10:00", "12:30"),
        hidden: `fenster=${key}&stunden=1&minuten=30`,
        overviewSearch: "stunden=1&minuten=30",
      },
    },
    ausserhalb: {
      title: "Fehler: Startzeit außerhalb des Zeitfensters",
      figma: figma("2230-165411"),
      status: {
        kind: "differs",
        reason: [
          "Fehlertext „Die Startzeit muss zwischen 10:00 und 14:00 liegen.“ statt „Wählen Sie eine Startzeit innerhalb des oben gewählten Zeitfensters.“",
          ...differs,
        ].join("; "),
      },
      loaderData: base,
      actionData: failed("15", "00", messages.outside("10:00", "14:00")),
    },
    "zu-spaet": {
      title: "Fehler: Startzeit lässt die Mindestdauer nicht übrig",
      status: { kind: "needs-design" },
      loaderData: { ...base, hint: messages.hint("10:00", "12:30") },
      actionData: failed("13", "00", messages.tooShort("12:30", formatMinutes(90))),
    },
    ungueltig: {
      title: "Fehler: Startzeit ungültig",
      status: { kind: "needs-design" },
      loaderData: base,
      actionData: failed("", "", messages.start),
    },
    zeitumstellung: {
      title: "Fehler: Uhrzeit bei Zeitumstellung",
      status: { kind: "needs-design" },
      loaderData: base,
      actionData: failed("02", "30", messages.notExactlyOnce),
    },
  },
});

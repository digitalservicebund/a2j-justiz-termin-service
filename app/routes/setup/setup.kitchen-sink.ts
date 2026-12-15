import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";
import { toSitzungstagRow } from "~/routes/settings/hearing-schedule";
import { emptyHours, messages, toHoursInput } from "~/routes/settings/schema";

import type * as route from "./setup";
import SetupSchedule from "./setup";

const reason =
  "Kein „Zurück“: es ist der erste Schritt der Einrichtung, davor gibt es keine Seite; Uhrzeitfelder des Browsers „Beginn“ und „Ende“ statt Stunde und Minute (Pilotfunktion „native-date-time“)";

const filled = {
  user: judge,
  hours: toHoursInput({
    start: Temporal.PlainTime.from("08:30"),
    end: Temporal.PlainTime.from("17:00"),
  }),
  rows: [
    toSitzungstagRow({
      id: "s1",
      weekday: 2,
      hours: { start: Temporal.PlainTime.from("08:30"), end: Temporal.PlainTime.from("16:00") },
    }),
    toSitzungstagRow({
      id: "s2",
      weekday: 4,
      hours: { start: Temporal.PlainTime.from("10:00"), end: Temporal.PlainTime.from("15:30") },
    }),
  ],
};

export const setupEntry = kitchenSinkEntry<typeof route>({
  id: "einrichtung",
  title: "Einrichtung: Verhandlungszeiten und Sitzungstage",
  path: "/einrichtung",
  figma: figma("2668-123386"),
  Component: SetupSchedule,
  states: {
    leer: {
      title: "Ohne Angaben",
      status: { kind: "differs", reason },
      loaderData: { user: judge, hours: emptyHours, rows: [] },
    },
    ausgefuellt: {
      title: "Mit Verhandlungszeiten und Sitzungstagen",
      figma: figma("2814-166536"),
      status: { kind: "differs", reason },
      loaderData: filled,
    },
    fehler: {
      title: "Verhandlungszeiten: nur die Startzeit",
      status: {
        kind: "needs-design",
        reason: "Fehlerdarstellung wie im Formular eines Sitzungstags (Figma 2814-165848)",
      },
      loaderData: filled,
      actionData: {
        hours: {
          values: { ...emptyHours, startHour: "08", startMinute: "30" },
          errors: { end: messages.end },
        },
      },
    },
  },
});

import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import {
  describeSitzungstag,
  emptySitzungstag,
  messages,
  toSitzungstagInput,
  type SitzungstagInput,
} from "./schema";
import type * as route from "./sitzungstag";
import SitzungstagPage from "./sitzungstag";

const tuesday = toSitzungstagInput({ weekday: 2, start: 8 * 60 + 30, end: 16 * 60 });

const invalidTimes: SitzungstagInput = {
  weekday: "",
  startHour: "99",
  startMinute: "99",
  endHour: "99",
  endMinute: "99",
};

const layout =
  "Mit Seitenleiste und Breadcrumb „Einstellungen“ statt „Einrichtung“; Kicker „Sitzungstage“ statt „Einrichtung“; Überschrift „Wann ist Ihr Sitzungstag und wann sind Ihre reguläre Verhandlungszeiten?“ statt „An welchem Tag und zu welchen Zeiten verhandeln Sie üblicherweise?“; Einleitungstext kürzer; „Reguläre Verhandlungszeiten“ als Pflichtfeld statt „Abweichende Verhandlungszeiten - Optional“; Feldbeschriftungen „Beginn“/„Ende“ über Stunde/Minute";

export const sitzungstagEntry = kitchenSinkEntry<typeof route>({
  id: "sitzungstag",
  title: "Sitzungstag",
  path: "/einstellungen/sitzungstage/:sitzungstagId",
  figma: figma("2814-165482"),
  Component: SitzungstagPage,
  states: {
    neu: {
      title: "Neuer Sitzungstag",
      status: { kind: "differs", reason: layout },
      loaderData: { user: judge, values: emptySitzungstag },
    },
    bearbeiten: {
      title: "Sitzungstag bearbeiten",
      status: { kind: "differs", reason: layout },
      loaderData: { user: judge, values: tuesday },
    },
    "fehler-angaben": {
      title: "Wochentag und Zeiten fehlen oder ungültig",
      figma: figma("2814-165848"),
      status: {
        kind: "differs",
        reason: `${layout}; je eine Meldung für Start- und Endzeit („Geben Sie eine gültige Startzeit an.“, „… Endzeit an.“) statt „Geben Sie gültige Verhandlungszeiten an.“`,
      },
      loaderData: { user: judge, values: emptySitzungstag },
      actionData: {
        values: invalidTimes,
        errors: { weekday: messages.weekday, start: messages.start, end: messages.end },
      },
    },
    "fehler-endzeit": {
      title: "Endzeit vor Startzeit",
      figma: figma("2814-165848"),
      status: {
        kind: "differs",
        reason: `${layout}; Meldung „Die Endzeit muss nach der Startzeit liegen.“ hat im Design keine Entsprechung`,
      },
      loaderData: { user: judge, values: emptySitzungstag },
      actionData: {
        values: { ...tuesday, startHour: "16", endHour: "08" },
        errors: { range: messages.range },
      },
    },
    "fehler-ueberschneidung": {
      title: "Überschneidung mit anderem Sitzungstag",
      figma: figma("2814-165848"),
      status: {
        kind: "differs",
        reason: `${layout}; Meldung nennt den überschneidenden Sitzungstag („Dieser Sitzungstag überschneidet sich mit …“)`,
      },
      loaderData: { user: judge, values: emptySitzungstag },
      actionData: {
        values: { ...tuesday, startHour: "10" },
        errors: {
          overlap: messages.overlap(
            describeSitzungstag({ weekday: 2, start: 9 * 60, end: 12 * 60 }),
          ),
        },
      },
    },
  },
});

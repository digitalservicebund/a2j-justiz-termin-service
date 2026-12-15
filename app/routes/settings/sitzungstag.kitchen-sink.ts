import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import { emptySitzungstag, messages, toSitzungstagInput, type SitzungstagInput } from "./schema";
import type * as route from "./sitzungstag";
import SitzungstagPage from "./sitzungstag";
import type { SitzungstagContext } from "./sitzungstag-page";

const thursday = toSitzungstagInput({
  weekday: 4,
  hours: { start: Temporal.PlainTime.from("10:00"), end: Temporal.PlainTime.from("15:30") },
});

const invalidTimes: SitzungstagInput = {
  weekday: "",
  startHour: "99",
  startMinute: "99",
  endHour: "99",
  endMinute: "99",
};

const labels =
  "Uhrzeitfelder des Browsers „Beginn“ und „Ende“ statt Stunde und Minute (Pilotfunktion „native-date-time“)";

// The states of the page, in the settings or in the setup (Einrichtung).
function states(context: SitzungstagContext) {
  const layout =
    context === "settings"
      ? `Mit Seitenleiste, Breadcrumb und Kicker „Einstellungen“ statt „Einrichtung“; ${labels}`
      : labels;
  const page = { user: judge, context };
  return {
    neu: {
      title: "Neuer Sitzungstag",
      status: { kind: "differs" as const, reason: layout },
      loaderData: { ...page, values: emptySitzungstag },
    },
    bearbeiten: {
      title: "Sitzungstag mit abweichenden Verhandlungszeiten bearbeiten",
      status: { kind: "differs" as const, reason: layout },
      loaderData: { ...page, values: thursday },
    },
    "fehler-angaben": {
      title: "Wochentag fehlt, Zeiten ungültig",
      figma: figma("2814-165848"),
      status: {
        kind: "differs" as const,
        reason: `${layout}; je eine Meldung für Start- und Endzeit („Geben Sie eine gültige Startzeit an.“, „… Endzeit an.“) statt „Geben Sie gültige Verhandlungszeiten an.“`,
      },
      loaderData: { ...page, values: emptySitzungstag },
      actionData: {
        values: invalidTimes,
        errors: { weekday: messages.weekday, start: messages.start, end: messages.end },
      },
    },
    "fehler-endzeit": {
      title: "Endzeit vor Startzeit",
      figma: figma("2814-165848"),
      status: {
        kind: "differs" as const,
        reason: `${layout}; eigener Text „Die Endzeit muss nach der Startzeit liegen.“ statt des Platzhalters „[Die Verhandlungszeit überschneidet sich .]“`,
      },
      loaderData: { ...page, values: emptySitzungstag },
      actionData: {
        values: { ...thursday, startHour: "16", endHour: "08" },
        errors: { range: messages.range },
      },
    },
    "fehler-wochentag-vergeben": {
      title: "Wochentag ist schon ein Sitzungstag",
      figma: figma("2814-165848"),
      status: {
        kind: "differs" as const,
        reason: `${layout}; eigener Text „Donnerstag ist schon ein Sitzungstag. …“ unter dem Wochentag statt des Platzhalters „[Die Verhandlungszeit überschneidet sich .]“: jeder Wochentag ist höchstens einmal ein Sitzungstag`,
      },
      loaderData: { ...page, values: emptySitzungstag },
      actionData: {
        values: { ...emptySitzungstag, weekday: "4" },
        errors: { sameWeekday: messages.sameWeekday("Donnerstag") },
      },
    },
  };
}

export const sitzungstagEntry = kitchenSinkEntry<typeof route>({
  id: "sitzungstag",
  title: "Sitzungstag (Einstellungen)",
  path: "/einstellungen/sitzungstage/:sitzungstagId",
  figma: figma("2814-165482"),
  Component: SitzungstagPage,
  states: states("settings"),
});

export const setupSitzungstagEntry = kitchenSinkEntry<typeof route>({
  id: "einrichtung-sitzungstag",
  title: "Sitzungstag (Einrichtung)",
  path: "/einrichtung/sitzungstage/:sitzungstagId",
  figma: figma("2814-165482"),
  Component: SitzungstagPage,
  states: states("setup"),
});

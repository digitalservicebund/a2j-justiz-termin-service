import { windowKey } from "~/core/domain/availability";
import { reviewFilterPath, startTimePath } from "~/lib/web/paths";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma } from "~/routes/kitchen-sink/fixtures";

import { describeWindow } from "./answers";
import { appointment, appointmentId, judge, slots } from "./answers.kitchen-sink-fixtures";
import type * as route from "./select";
import ReviewWindows from "./select";

// One row per remaining window, here every slot whole.
const rows = (search = "") =>
  slots.map((slot) => {
    const key = windowKey({ slotId: slot.id, ...slot });
    return {
      key,
      ...describeWindow(slot),
      href: startTimePath(appointmentId, `fenster=${key}${search ? `&${search}` : ""}`),
    };
  });

const badges = [
  "Teilnahmepflicht: Alle (4)",
  "Zeitliche Präferenz: Keine",
  "Wochentag: Sitzungstage",
  "Mindestdauer: Keine",
];

const base = {
  user: judge,
  appointment,
  badges,
  filterHref: reviewFilterPath(appointmentId),
  unanswered: 0,
  rows: rows(),
};

const differs = [
  "Eine Zeile ist ein übriger Zeitraum, in dem alle angehakten Personen Zeit haben, nicht das ganze vorgeschlagene Zeitfenster",
  "Ohne „Neue Zeitfenster vorschlagen“ und „Anderen Termin auswählen“, bis diese Abläufe gestaltet sind",
  "Datum mit Wochentag, wie in den anderen Tabellen",
  "Spalte „Aktionen“ wie in jeder Tabelle",
  "Breadcrumb „Übersicht › Terminanfrage › Zeitfenster überprüfen“",
  "Badges zeigen die tatsächliche Zahl der angehakten Personen und die Vorgaben (Sitzungstage)",
  deadlineDiffers,
];

const filteredSearch = "pflicht=p1&pflicht=p4&zeit=vormittags&stunden=1&minuten=30";

export const reviewWindowsEntry = kitchenSinkEntry<typeof route>({
  id: "zeitfenster-ueberpruefen",
  title: "Zeitfenster überprüfen",
  path: "/overview/:appointmentId/select",
  figma: figma("2669-173461"),
  Component: ReviewWindows,
  states: {
    standard: {
      title: "Vorgaben der Filter",
      status: { kind: "differs", reason: differs.join("; ") },
      loaderData: base,
    },
    gefiltert: {
      title: "Gefiltert",
      status: {
        kind: "differs",
        reason: [
          ...differs,
          "Vormittags schneidet um 12:00 ab; Zeiträume kürzer als die Mindestdauer fehlen",
        ].join("; "),
      },
      loaderData: {
        ...base,
        badges: [
          "Teilnahmepflicht: 2 von 4",
          "Zeitliche Präferenz: Vormittags",
          "Wochentag: Sitzungstage",
          "Mindestdauer: 1:30 Std.",
        ],
        filterHref: reviewFilterPath(appointmentId, filteredSearch),
        rows: rows(filteredSearch)
          .slice(0, 2)
          .map((row, index) => (index === 0 ? { ...row, time: "10:00 bis 12:00" } : row)),
      },
    },
    "noch-nicht-geantwortet": {
      title: "Personen ohne Antwort",
      status: {
        kind: "needs-design",
        reason:
          "Hinweis „2 Personen haben noch nicht geantwortet.“: Sie schränken die Zeiträume nicht ein",
      },
      loaderData: { ...base, unanswered: 2 },
    },
    leer: {
      title: "Keine Zeitfenster",
      figma: figma("3033-141314"),
      status: {
        kind: "differs",
        reason: [
          "Ohne „Neue Zeitfenster vorschlagen“ und „Anderen Termin auswählen“; dafür ein Link „Filter anpassen“",
          "Leere Liste als grauer Block ohne Tabellenkopf",
          "Breadcrumb „Übersicht › Terminanfrage › Zeitfenster überprüfen“",
          "Badges zeigen die tatsächliche Zahl der angehakten Personen und die Vorgaben (Sitzungstage)",
          deadlineDiffers,
        ].join("; "),
      },
      loaderData: {
        ...base,
        badges: [...badges.slice(0, 3), "Mindestdauer: 5:00 Std."],
        filterHref: reviewFilterPath(appointmentId, "stunden=5"),
        rows: [],
      },
    },
  },
});

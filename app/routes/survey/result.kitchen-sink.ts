import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./result";
import SurveyResult from "./result";
import { windowRows } from "./schema";

const windows = windowRows([
  {
    id: "w1",
    start: Temporal.Instant.from("2099-11-09T09:00:00Z"),
    end: Temporal.Instant.from("2099-11-09T13:00:00Z"),
  },
  {
    id: "w2",
    start: Temporal.Instant.from("2099-11-09T14:00:00Z"),
    end: Temporal.Instant.from("2099-11-09T15:30:00Z"),
  },
  {
    id: "w3",
    start: Temporal.Instant.from("2099-11-11T08:00:00Z"),
    end: Temporal.Instant.from("2099-11-11T10:00:00Z"),
  },
]);

// The sorry page, also shown on the survey form once no window is left.
const noOptionDiffers =
  "Überschrift „…kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben“ wie in 2305-191779 statt „…, dass allen Verfahrensbeteiligten passt“; Zeitfenster-Tabelle mit Wochentag im Datum und ohne Spalte „Aktionen“ (offene Frage an das Design); ohne „Terminblocker im Kalender speichern“, das Figma hier zeigt: die Seite hat keine Zeitfenster, die sich jemand freihalten müsste, und auf dem Anfrageformular gibt es noch keine Datei; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Hinweis „…eine neue Terminanfrage erstellen“ statt „…eine neue Zeitfenster vorschlagen“";

const survey = {
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  proposedWindows: [],
  calendarPath: "/anfrage/kitchen-sink-token/terminblocker.ics?teilnehmer=kitchen-sink-guest",
};

export const surveyResultEntry = kitchenSinkEntry<typeof route>({
  id: "anfrage-naechste-schritte",
  title: "Anfrage: Nächste Schritte",
  path: "/anfrage/:token/naechste-schritte",
  figma: figma("2305-190340"),
  Component: SurveyResult,
  states: {
    gast: {
      title: "Gast, nicht angemeldet",
      // Figma has one page for guests of the universal link (2829-135820) and of a personal link.
      figma: figma("2667-113622"),
      status: {
        kind: "differs",
        reason:
          "Zeitfenster-Tabelle mit Wochentag im Datum; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ unter Schritt 2 (Figma zeigt es auf dieser Seite nicht)",
      },
      loaderData: { ...survey, user: null, windows },
    },
    angemeldet: {
      title: "Angemeldet",
      // Figma shows the page without the sidebar only.
      status: { kind: "needs-design" },
      loaderData: { ...survey, user: judge, windows },
    },
    "kein-zeitfenster": {
      title: "Kein Zeitfenster passt",
      figma: figma("2330-76560"),
      status: { kind: "differs", reason: noOptionDiffers },
      loaderData: { ...survey, user: null, windows: [], proposedWindows: windows },
    },
    "kein-zeitfenster-ohne-vorschlaege": {
      title: "Kein Zeitfenster passt, keine Vorschläge",
      figma: figma("2305-191779"),
      status: {
        kind: "differs",
        reason:
          "Zusätzlich „Verhandlungsdaten“; „…eine neue Terminanfrage erstellen“ statt „…neue Zeitfenster vorschlagen“; Breadcrumb „Terminanfrage“ statt „Beantworten der Terminanfrage“",
      },
      loaderData: { ...survey, user: null, windows: [], proposedWindows: [] },
    },
  },
});

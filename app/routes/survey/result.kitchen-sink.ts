import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./result";
import SurveyResult from "./result";
import { groupWindows } from "./schema";

const days = groupWindows([
  { id: "w1", start: new Date("2099-11-09T09:00:00Z"), end: new Date("2099-11-09T13:00:00Z") },
  { id: "w2", start: new Date("2099-11-09T14:00:00Z"), end: new Date("2099-11-09T15:30:00Z") },
  { id: "w3", start: new Date("2099-11-11T08:00:00Z"), end: new Date("2099-11-11T10:00:00Z") },
]);

// The sorry page, also shown on the survey form once no window is left.
export const noOptionDiffers =
  "Zeitfenster als Beschreibungsliste statt Tabelle mit „Aktionen“; ohne „Terminblocker im Kalender speichern“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Hinweis „…eine neue Terminumfrage erstellen“ statt „…eine neue Zeitfenster vorschlagen“; Breadcrumb „Terminumfrage“ statt „Terminanfrage“";

const survey = {
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  proposedDays: [],
  calendarPath: "/umfrage/kitchen-sink-token/terminblocker.ics?teilnehmer=kitchen-sink-guest",
};

export const surveyResultEntry = kitchenSinkEntry<typeof route>({
  id: "umfrage-naechste-schritte",
  title: "Umfrage: Nächste Schritte",
  path: "/umfrage/:token/naechste-schritte",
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
          "Zeitfenster als Beschreibungsliste statt Tabelle; Schritttexte noch nicht an Figma angepasst: Schritt 1 mit „…, bis vom Gericht ein Termin festgelegt wurde“, Schritte 2 und 3 anders formuliert; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ unter Schritt 2 (Figma zeigt es auf dieser Seite nicht); Breadcrumb „Terminumfrage“ statt „Terminanfrage“",
      },
      loaderData: { ...survey, user: null, days },
    },
    angemeldet: {
      title: "Angemeldet",
      // Figma shows the page without the sidebar only.
      status: { kind: "needs-design" },
      loaderData: { ...survey, user: judge, days },
    },
    "kein-zeitfenster": {
      title: "Kein Zeitfenster passt",
      figma: figma("2330-76560"),
      status: { kind: "differs", reason: noOptionDiffers },
      loaderData: { ...survey, user: null, days: [], proposedDays: days },
    },
    "kein-zeitfenster-ohne-vorschlaege": {
      title: "Kein Zeitfenster passt, keine Vorschläge",
      figma: figma("2305-191779"),
      status: {
        kind: "differs",
        reason:
          "Zusätzlich „Verhandlungsdaten“; Hinweis „…kein Zeitfenster, dass allen Verfahrensbeteiligten passt“ statt „…an dem alle Verfahrensbeteiligten Zeit haben“; „…eine neue Terminumfrage erstellen“ statt „…neue Zeitfenster vorschlagen“; Breadcrumb „Terminumfrage“ statt „Beantworten der Terminanfrage“",
      },
      loaderData: { ...survey, user: null, days: [], proposedDays: [] },
    },
  },
});

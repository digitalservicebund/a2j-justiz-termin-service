import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./absences";
import SurveyAbsences from "./absences";

const page = {
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  sitzungstage: ["Dienstags von 08:30 bis 16:30", "Donnerstags von 09:30 bis 17:00"],
  absences: [],
  addDayPath: "#",
  addRangePath: "#",
  nextPath: "#",
};

const filled = [
  { id: "a1", label: "22. Dezember 2099 bis 10. Januar 2100", editPath: "#" },
  { id: "a2", label: "1. bis 7. Februar 2100", editPath: "#" },
  { id: "a3", label: "19. Februar 2100", editPath: "#" },
];

// Shared by the states built from a Figma node.
const differs = `Kein Button „Zurück“: Die Verfügbarkeiten sind an dieser Stelle schon gespeichert, davor gibt es keine Seite mehr; Hinweis „Fügen Sie zum Beispiel Ihren Urlaub hinzu.“ ohne „wiederkehrende Abwesenheiten“ (Abwesenheiten wiederholen sich nicht); Uhrzeiten mit führender Null („09:30“); ${deadlineDiffers}`;

export const surveyAbsencesEntry = kitchenSinkEntry<typeof route>({
  id: "anfrage-abwesenheiten",
  title: "Anfrage: Abwesenheiten",
  path: "/anfrage/:token/abwesenheiten",
  figma: figma("2680-115692"),
  Component: SurveyAbsences,
  states: {
    leer: {
      title: "Keine Abwesenheiten",
      figma: figma("2680-115692"),
      status: {
        kind: "differs",
        reason: `Leere Liste als grauer Block ohne Tabellenkopf; ${differs}`,
      },
      loaderData: page,
    },
    gefuellt: {
      title: "Mit Abwesenheiten",
      figma: figma("2680-115690"),
      status: { kind: "differs", reason: differs },
      loaderData: { ...page, absences: filled },
    },
    "sitzungstage-ohne-zeiten": {
      title: "Sitzungstage ohne Verhandlungszeiten",
      status: {
        kind: "needs-design",
        reason: "Ohne bekannte Verhandlungszeiten nennt die Liste nur den Wochentag",
      },
      loaderData: { ...page, sitzungstage: ["Dienstags", "Donnerstags"], absences: filled },
    },
    "ohne-sitzungstage": {
      title: "Richter bzw. Richterin ohne Sitzungstage",
      status: {
        kind: "needs-design",
        reason:
          "Ohne Sitzungstage fehlt der Kasten „Verhandlungszeiten des Richters bzw. der Richterin“",
      },
      loaderData: { ...page, sitzungstage: [], absences: filled },
    },
  },
});

import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./created";
import CreateTerminCreated from "./created";
import { draftSlotInputs } from "./draft.kitchen-sink";
import { slotWindows } from "./slot-days";

const page = {
  user: judge,
  windows: slotWindows(draftSlotInputs),
  responseDeadline,
  surveyUrl:
    "http://localhost:3000/verhandlungstermin-finder/anfrage/kitchen-sink-token-0000000000000",
  calendarPath: "/overview/kitchen-sink-appointment/terminanfrage.ics",
  invited: { email: 3, erv: 0 },
  notSent: [],
  guestsPath: "/overview/kitchen-sink-appointment#verfahrensbeteiligte",
};

// What every state has in common.
const common =
  "Seitenleiste mit zusätzlichem Punkt „Kalender“; Rückmeldedatum im Schritt 1 mit Wochentag, Jahr und „, 23:59 Uhr“ statt „am 27. November“; Zeitfenster-Tabelle mit Wochentag im Datum; Kopier-Button mit Kopier- statt Link-Symbol (ohne JavaScript Textfeld mit Kopier-Hinweis statt Link und Button); Schritt 3 ohne „oder das Rückmeldedatum erreicht wurde“, weil die App diese Benachrichtigung noch nicht verschickt";

// Figma only knows invitations by e-mail. The app also invites through the ERV.
const ervCount =
  "Banner zählt auch die Einladungen über das ERV („… per E-Mail und … über das ERV eingeladen“), Figma kennt nur „per E-Mail“ (offene Frage an das Design)";

export const createdEntry = kitchenSinkEntry<typeof route>({
  id: "terminanfrage-erstellt",
  title: "Terminanfrage erstellt: Nächste Schritte",
  path: "/overview/:appointmentId/created",
  figma: figma("2874-128417"),
  Component: CreateTerminCreated,
  states: {
    "mit-beteiligten": {
      title: "Verfahrensbeteiligte per E-Mail eingeladen",
      figma: figma("2874-128417"),
      status: { kind: "differs", reason: common },
      loaderData: page,
    },
    "mit-erv": {
      title: "Verfahrensbeteiligte per E-Mail und über das ERV eingeladen",
      figma: figma("2874-128417"),
      status: { kind: "differs", reason: `${ervCount}; ${common}` },
      loaderData: { ...page, invited: { email: 2, erv: 1 } },
    },
    "ohne-beteiligte": {
      title: "Niemand eingeladen, nur Link zur Terminanfrage",
      figma: figma("2874-128438"),
      status: { kind: "differs", reason: common },
      loaderData: { ...page, invited: { email: 0, erv: 0 } },
    },
    "nicht-gesendet": {
      title: "Fehler: Einladungen nicht gesendet",
      status: { kind: "needs-design" },
      loaderData: { ...page, invited: { email: 1, erv: 0 }, notSent: ["Person B", "Person C"] },
    },
  },
});

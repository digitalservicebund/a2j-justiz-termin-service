import { formatInstant } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./selected";
import OverviewSelected from "./selected";

export const overviewSelectedEntry = kitchenSinkEntry<typeof route>({
  id: "termin-ausgewaehlt",
  title: "Termin ausgewählt",
  path: "/overview/:appointmentId/selected",
  figma: figma("2305-192542"),
  Component: OverviewSelected,
  states: {
    "naechste-schritte": {
      title: "Nächste Schritte",
      status: {
        kind: "differs",
        reason:
          "Ohne Seitenleiste; Banner ohne „dem“ und ohne „… wurden per E-Mail informiert“, dafür mit Buttons „Nächste Schritte“ und „Zu den Terminumfragen“ statt Link „Zur Übersicht“; zwei Schritte statt vier (ohne „Notieren Sie sich den Termin im Kalender“ mit Kalender-Buttons und ohne „Hinterlegen Sie den Termin im Fachverfahren“); Schritt 1 „Informieren Sie alle Verfahrensbeteiligten und Ihre Servicestelle …“ statt „… ohne E-Mail-Adresse …“",
      },
      loaderData: {
        user: judge,
        aktenzeichen: "574 C 2/99",
        court: "Court X",
        termin: formatInstant(new Date("2099-11-09T10:30:00Z")),
      },
    },
  },
});

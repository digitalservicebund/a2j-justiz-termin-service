import { formatInstant } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./selected";
import OverviewSelected from "./selected";

export const overviewSelectedEntry = kitchenSinkEntry<typeof route>({
  id: "termin-ausgewaehlt",
  title: "Termin ausgewählt",
  path: "/overview/:appointmentId/selected",
  figma: figma("2829-131227"),
  Component: OverviewSelected,
  states: {
    "naechste-schritte": {
      title: "Nächste Schritte",
      status: {
        kind: "differs",
        reason:
          "Ohne Seitenleiste; Banner ohne „dem“ und ohne „… wurden per E-Mail informiert“, dafür mit Buttons „Nächste Schritte“ und „Zu den Terminanfragen“ statt Link „Zur Übersicht“; drei Schritte statt vier (ohne „Hinterlegen Sie den Termin im Fachverfahren“); Schritttexte noch nicht an Figma angepasst: Schritt 2 „Informieren Sie alle Verfahrensbeteiligten und Ihre Servicestelle …“ statt „… ohne E-Mail-Adresse …“; Termin steht fest: Text nennt keine vorgeschlagenen Zeitfenster (bewusste Abweichung von Figma)",
      },
      loaderData: {
        user: judge,
        aktenzeichen: "574 C 2/99",
        court: "Court X",
        termin: formatInstant(Temporal.Instant.from("2099-11-09T10:30:00Z")),
        calendarPath: "/overview/kitchen-sink-appointment/terminanfrage.ics",
      },
    },
  },
});

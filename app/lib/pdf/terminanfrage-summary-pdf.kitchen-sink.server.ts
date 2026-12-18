import type { KitchenSinkPdfEntry } from "../../routes/kitchen-sink/pdf-entry.ts";
import {
  complexSummary,
  complexSummaryStatus,
  fixtureNow,
} from "./terminanfrage-summary-pdf.fixtures.ts";
import { renderTerminanfrageSummaryPdf } from "./terminanfrage-summary-pdf.ts";

export const terminanfrageSummaryPdfEntry: KitchenSinkPdfEntry = {
  id: "zusammenfassung",
  title: "PDF: Zusammenfassung der Terminanfrage",
  madeWhen:
    "Für die Richterin oder den Richter zum Herunterladen auf der Seite einer veröffentlichten Terminanfrage, als Vermerk für die Akte",
  states: {
    "alle-faelle": {
      title:
        "Alle Fälle in einem Dokument: Termin bestätigt, Antworten jeder Art, Nachrichten auf allen Kanälen mit jedem Ergebnis, mehrere Seiten",
      status: { kind: "needs-design" },
      render: () =>
        renderTerminanfrageSummaryPdf(complexSummary, {
          now: fixtureNow,
          statusText: complexSummaryStatus,
        }),
    },
  },
};

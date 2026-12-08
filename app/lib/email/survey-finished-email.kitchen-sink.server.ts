import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { figma } from "../../routes/kitchen-sink/fixtures.ts";
import { previewCourt, previewLinks, previewOverview } from "./email-fixtures.server.ts";
import { renderSurveyFinishedEmail } from "./survey-finished-email.ts";

export const surveyFinishedEmailEntry: KitchenSinkEmailEntry = {
  id: "terminanfrage-abgeschlossen",
  title: "E-Mail: Terminanfrage abgeschlossen",
  sentWhen: "An die Richterin oder den Richter, sobald eine Terminanfrage abgeschlossen ist",
  states: {
    "alle-geantwortet": {
      title: "Alle haben geantwortet",
      figma: figma("2874-128446"),
      status: {
        kind: "differs",
        reason:
          "Kein „Rückmeldung spätestens am“ (diese E-Mail nennt das Rückmeldedatum noch nicht); zusätzliche Zeile zum Kalenderanhang; Inhalt bündig mit dem Kopf statt eingerückt; Kalenderdatei (.ics) im Anhang",
      },
      render: () =>
        renderSurveyFinishedEmail({
          reason: "all-answered",
          overview: previewOverview(true),
          court: previewCourt,
          ...previewLinks,
        }),
    },
    "kein-zeitfenster": {
      title: "Kein Zeitfenster passt",
      status: {
        kind: "needs-design",
        reason: "Kein Figma-Entwurf; Wortlaut von Betreff und Überschrift vorläufig",
      },
      render: () =>
        renderSurveyFinishedEmail({
          reason: "no-window",
          overview: previewOverview(false),
          court: previewCourt,
          ...previewLinks,
        }),
    },
  },
};

import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { renderAnswerReceivedEmail } from "./answer-received-email.ts";
import { previewCourt, previewLinks, previewOverview } from "./email-fixtures.server.ts";

export const answerReceivedEmailEntry: KitchenSinkEmailEntry = {
  id: "neue-antwort",
  title: "E-Mail: Neue Antwort auf Ihre Terminumfrage",
  sentWhen:
    "An die Richterin oder den Richter bei jeder Antwort, wenn in den Einstellungen eingeschaltet",
  states: {
    antwort: {
      title: "Eine beteiligte Person hat geantwortet",
      status: { kind: "needs-design" },
      render: () =>
        renderAnswerReceivedEmail({
          overview: previewOverview(true),
          responder: { id: "p2", name: "Person B" },
          court: previewCourt,
          terminUrl: previewLinks.terminUrl,
          organizerEmail: previewLinks.organizerEmail,
        }),
    },
  },
};

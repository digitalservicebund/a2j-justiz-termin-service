import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { renderDeliveryFailedEmail, type DeliveryFailedEmail } from "./delivery-failed-email.ts";
import { previewCourt, previewLinks } from "./email-fixtures.server.ts";

const notice: DeliveryFailedEmail = {
  aktenzeichen: "574 C 65412/26",
  court: previewCourt,
  undelivered: [{ guest: "Person A", kind: "invitation", channel: "email" }],
  terminUrl: previewLinks.terminUrl,
};

export const deliveryFailedEmailEntry: KitchenSinkEmailEntry = {
  id: "nicht-zugestellt",
  title: "E-Mail: Nachricht nicht zugestellt",
  sentWhen:
    "An die Richterin oder den Richter um 6 Uhr, wenn eine Einladung oder Erinnerung nach dem Senden doch nicht ankam (Bounce, ERV-Fehler, keine Antwort des ERV), solange die Terminanfrage offen ist",
  states: {
    eine: {
      title: "Eine Nachricht",
      status: { kind: "needs-design" },
      render: () => renderDeliveryFailedEmail(notice),
    },
    mehrere: {
      title: "Mehrere Nachrichten, ohne Gericht",
      status: { kind: "needs-design" },
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          court: null,
          undelivered: [
            { guest: "Person A", kind: "invitation", channel: "email" },
            { guest: "Person B", kind: "invitation", channel: "erv" },
            { guest: "Person C", kind: "reminder", channel: "erv" },
          ],
        }),
    },
    "ohne-namen": {
      title: "Personen ohne Namen: E-Mail-Adresse bzw. SAFE-ID des Kanals",
      status: { kind: "needs-design" },
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          undelivered: [
            { guest: "person.a@example.com", kind: "invitation", channel: "email" },
            {
              guest: "DE.Example.00000000-0000-4000-8000-000000000002.0001",
              kind: "invitation",
              channel: "erv",
            },
          ],
        }),
    },
    "nur-erinnerung-erv": {
      title: "Nur eine Erinnerung über das ERV: ohne E-Mail-Adresse und ohne erneutes Senden",
      status: { kind: "needs-design" },
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          undelivered: [{ guest: "Person C", kind: "reminder", channel: "erv" }],
        }),
    },
  },
};

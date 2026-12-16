import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { renderDeliveryFailedEmail, type DeliveryFailedEmail } from "./delivery-failed-email.ts";
import { previewCourt, previewLinks } from "./email-fixtures.server.ts";

const notice: DeliveryFailedEmail = {
  aktenzeichen: "574 C 65412/26",
  court: previewCourt,
  undelivered: [{ guestId: "p1", guest: "Person A", kind: "invitation", channel: "email" }],
  terminUrl: previewLinks.terminUrl,
};

const needsDesign = { kind: "needs-design" } as const;

export const deliveryFailedEmailEntry: KitchenSinkEmailEntry = {
  id: "nicht-zugestellt",
  title: "E-Mail: Nachricht nicht zugestellt",
  sentWhen:
    "An die Richterin oder den Richter um 6 Uhr, wenn eine Einladung oder Erinnerung nach dem Senden doch nicht ankam (Bounce, ERV-Fehler, keine Antwort des ERV), solange die Terminanfrage offen ist",
  states: {
    eine: {
      title: "Eine Nachricht",
      status: needsDesign,
      render: () => renderDeliveryFailedEmail(notice),
    },
    mehrere: {
      title: "Mehrere Nachrichten auf beiden Kanälen, ohne Gericht",
      status: needsDesign,
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          court: null,
          undelivered: [
            { guestId: "p1", guest: "Person A", kind: "invitation", channel: "email" },
            { guestId: "p2", guest: "Person B", kind: "invitation", channel: "erv" },
            { guestId: "p3", guest: "Person C", kind: "reminder", channel: "erv" },
          ],
        }),
    },
    "zwei-e-mails": {
      title: "Zwei E-Mails: E-Mail-Adressen und Links in der Mehrzahl",
      status: needsDesign,
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          undelivered: [
            { guestId: "p1", guest: "Person A", kind: "invitation", channel: "email" },
            { guestId: "p2", guest: "Person B", kind: "invitation", channel: "email" },
          ],
        }),
    },
    "ohne-namen": {
      title: "Eine Person ohne Namen auf beiden Kanälen: E-Mail-Adresse bzw. SAFE-ID des Kanals",
      status: needsDesign,
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          undelivered: [
            { guestId: "p1", guest: "person.a@example.com", kind: "invitation", channel: "email" },
            {
              guestId: "p1",
              guest: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
              kind: "invitation",
              channel: "erv",
            },
          ],
        }),
    },
    "nur-erinnerung-erv": {
      title: "Nur eine Erinnerung über das ERV: ohne E-Mail-Adresse und ohne erneutes Senden",
      status: needsDesign,
      render: () =>
        renderDeliveryFailedEmail({
          ...notice,
          undelivered: [{ guestId: "p3", guest: "Person C", kind: "reminder", channel: "erv" }],
        }),
    },
  },
};

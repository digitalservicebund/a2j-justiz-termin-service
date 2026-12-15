import { dayFromWire } from "../../core/domain/time/wire.ts";
import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { figma, responseDeadline } from "../../routes/kitchen-sink/fixtures.ts";
import { previewCourt } from "./email-fixtures.server.ts";
import { renderInvitationEmail, type InvitationEmail } from "./invitation-email.ts";

// 10:00 to 12:00 and 14:00 to 16:00 Berlin time.
const invitation: InvitationEmail = {
  aktenzeichen: "574 C 65412/26",
  court: previewCourt,
  responseDeadline: dayFromWire(responseDeadline),
  slots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2099-01-14T09:00:00Z"),
      end: Temporal.Instant.from("2099-01-14T11:00:00Z"),
    },
    {
      id: "s2",
      start: Temporal.Instant.from("2099-01-19T13:00:00Z"),
      end: Temporal.Instant.from("2099-01-19T15:00:00Z"),
    },
  ],
  surveyUrl: "https://example.com/verhandlungstermin-finder/anfrage/kitchen-sink",
};

export const invitationEmailEntry: KitchenSinkEmailEntry = {
  id: "einladung",
  title: "E-Mail: Einladung zur Terminanfrage",
  sentWhen:
    "An eine verfahrensbeteiligte Person, wenn die Richterin oder der Richter sie per E-Mail einlädt",
  states: {
    "mit-rueckmeldedatum": {
      title: "Mit Rückmeldedatum",
      figma: figma("2510-219037"),
      status: {
        kind: "differs",
        reason:
          "„Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich) als Textzeile statt Kasten; Überschrift „Sie sind eingeladen, …“ als Text statt Infokasten „Sie wurden zu einer Terminanfrage eingeladen.“; zusätzlich die vorgeschlagenen Zeitfenster und der Hinweis zum persönlichen Link; Button „Zur Terminanfrage“ statt Link „Verfügbarkeiten angeben“",
      },
      render: () => renderInvitationEmail(invitation),
    },
    "ohne-rueckmeldedatum": {
      title: "Ohne Rückmeldedatum (Terminanfrage von vor dem Rückmeldedatum)",
      status: { kind: "needs-design" },
      render: () => renderInvitationEmail({ ...invitation, responseDeadline: null }),
    },
  },
};

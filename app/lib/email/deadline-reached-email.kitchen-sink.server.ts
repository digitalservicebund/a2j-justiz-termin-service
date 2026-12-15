import { dayFromWire } from "../../core/domain/time/wire.ts";
import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { figma, responseDeadline } from "../../routes/kitchen-sink/fixtures.ts";
import { renderDeadlineReachedEmail, type DeadlineReachedEmail } from "./deadline-reached-email.ts";
import { previewCourt } from "./email-fixtures.server.ts";

const notice: DeadlineReachedEmail = {
  aktenzeichen: "574 C 65412/26",
  court: previewCourt,
  responseDeadline: dayFromWire(responseDeadline),
  selectUrl: "https://example.com/verhandlungstermin-finder/overview/kitchen-sink/select",
};

export const deadlineReachedEmailEntry: KitchenSinkEmailEntry = {
  id: "rueckmeldedatum-erreicht",
  title: "E-Mail: Rückmeldedatum erreicht",
  sentWhen:
    "An die Richterin oder den Richter am Tag nach dem Rückmeldedatum um 6 Uhr, wenn die Einstellung an ist und noch nicht alle geantwortet haben",
  figma: figma("2509-212764"),
  states: {
    "mit-gericht": {
      title: "Mit Gericht",
      status: {
        kind: "differs",
        reason:
          "„Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich), wie überall in der App",
      },
      render: () => renderDeadlineReachedEmail(notice),
    },
    "ohne-gericht": {
      title: "Ohne Gericht (Terminanfrage von vor der Gerichtsauswahl)",
      status: { kind: "needs-design" },
      render: () => renderDeadlineReachedEmail({ ...notice, court: null }),
    },
  },
};

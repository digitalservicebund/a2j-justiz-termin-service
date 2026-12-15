import { dayFromWire } from "../../core/domain/time/wire.ts";
import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { figma, responseDeadline } from "../../routes/kitchen-sink/fixtures.ts";
import {
  renderDeadlineReminderEmail,
  type DeadlineReminderEmail,
} from "./deadline-reminder-email.ts";
import { previewCourt } from "./email-fixtures.server.ts";

const reminder: DeadlineReminderEmail = {
  aktenzeichen: "574 C 65412/26",
  court: previewCourt,
  responseDeadline: dayFromWire(responseDeadline),
  surveyUrl: "https://example.com/verhandlungstermin-finder/anfrage/kitchen-sink",
};

export const deadlineReminderEmailEntry: KitchenSinkEmailEntry = {
  id: "erinnerung-rueckmeldedatum",
  title: "E-Mail: Erinnerung am Rückmeldedatum",
  sentWhen:
    "An eine per E-Mail eingeladene Person, die noch nicht geantwortet hat, am Tag des Rückmeldedatums um 6 Uhr",
  figma: figma("2510-219038"),
  states: {
    "mit-gericht": {
      title: "Mit Gericht",
      status: {
        kind: "differs",
        reason:
          "„Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich), wie überall in der App; die Vorschauzeile bleibt ohne Uhrzeit",
      },
      render: () => renderDeadlineReminderEmail(reminder),
    },
    "ohne-gericht": {
      title: "Ohne Gericht (Terminanfrage von vor der Gerichtsauswahl)",
      status: { kind: "needs-design" },
      render: () => renderDeadlineReminderEmail({ ...reminder, court: null }),
    },
  },
};

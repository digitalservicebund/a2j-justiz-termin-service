import type { KitchenSinkEmailEntry } from "../../routes/kitchen-sink/email-entry.ts";
import { figma } from "../../routes/kitchen-sink/fixtures.ts";
import { renderDeadlineReachedEmail, renderDeadlineReminderEmail } from "./deadline-emails.ts";
import { previewCourt, previewLinks } from "./email-fixtures.server.ts";

const termin = {
  aktenzeichen: "574 C 65412/26",
  court: previewCourt,
  responseDeadline: "2026-12-14",
};

const withTime =
  "„Rückmeldung spätestens am“ nennt auch die Uhrzeit (23:59 Uhr), wie die Seiten der App; Inhalt bündig mit dem Kopf statt eingerückt";

export const deadlineReminderEmailEntry: KitchenSinkEmailEntry = {
  id: "erinnerung-rueckmeldedatum",
  title: "E-Mail: Erinnerung am Rückmeldedatum",
  sentWhen:
    "An Verfahrensbeteiligte mit E-Mail-Adresse, die noch nicht geantwortet haben, am Rückmeldedatum ab 8 Uhr",
  figma: figma("2971-148263"),
  states: {
    standard: {
      title: "Standard",
      status: { kind: "differs", reason: withTime },
      render: () =>
        renderDeadlineReminderEmail({
          ...termin,
          surveyUrl: "https://example.com/verhandlungstermin-finder/anfrage/kitchen-sink",
        }),
    },
  },
};

export const deadlineReachedEmailEntry: KitchenSinkEmailEntry = {
  id: "rueckmeldedatum-erreicht",
  title: "E-Mail: Rückmeldedatum erreicht",
  sentWhen:
    "An die Richterin oder den Richter am Tag nach dem Rückmeldedatum ab 8 Uhr, wenn noch nicht alle geantwortet haben und die Einstellung an ist",
  figma: figma("2929-133901"),
  states: {
    standard: {
      title: "Standard",
      status: { kind: "differs", reason: withTime },
      render: () => renderDeadlineReachedEmail({ ...termin, terminUrl: previewLinks.terminUrl }),
    },
  },
};

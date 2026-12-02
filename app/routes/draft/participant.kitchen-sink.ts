import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./participant";
import CreateTerminParticipant from "./participant";
import { emptyParticipant, participantMessages } from "./participant.schema";

const page = { user: judge, cancelHref: "/overview/new?entwurf=kitchen-sink-draft" };
const add = { ...page, values: emptyParticipant };

// The page asks for more than the design in every state.
const common =
  "Überschrift „Wie erreichen Sie die Person?“ statt „Wie lautet die E-Mail-Adresse der Person?“; E-Mail-Adresse „Optional“; zusätzliches Feld „SAFE-ID“ mit Hinweis; anderer Hinweistext beim Namen";

export const participantEntry = kitchenSinkEntry<typeof route>({
  id: "verfahrensbeteiligte",
  title: "Terminumfrage erstellen: Verfahrensbeteiligte",
  path: "/overview/:appointmentId/verfahrensbeteiligte/:participantId",
  figma: figma("2486-252249"),
  Component: CreateTerminParticipant,
  states: {
    neu: {
      title: "Neue Person",
      status: { kind: "differs", reason: common },
      loaderData: add,
    },
    aendern: {
      title: "Person ändern",
      status: { kind: "needs-design" },
      loaderData: {
        ...page,
        values: {
          email: "person.b@example.com",
          safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
          name: "Person B",
        },
      },
    },
    "ohne-angaben": {
      title: "Fehler: Keine Angaben",
      figma: figma("2486-252526"),
      status: {
        kind: "differs",
        reason: `${common}; Fehlertext „Geben Sie eine E-Mail-Adresse oder eine SAFE-ID an.“ statt „Geben Sie eine E-Mail-Adresse an.“`,
      },
      loaderData: add,
      actionData: {
        values: emptyParticipant,
        errors: { email: participantMessages.emailRequired },
      },
    },
    "ungueltige-adresse": {
      title: "Fehler: Ungültige E-Mail-Adresse",
      figma: figma("2570-100188"),
      status: { kind: "differs", reason: common },
      loaderData: add,
      actionData: {
        values: { ...emptyParticipant, email: "person.b@" },
        errors: { email: participantMessages.emailInvalid },
      },
    },
    "zu-viele": {
      title: "Fehler: Höchstzahl erreicht",
      status: { kind: "needs-design" },
      loaderData: add,
      actionData: {
        values: { ...emptyParticipant, email: "person.b@example.com" },
        errors: { email: participantMessages.tooManyParticipants },
      },
    },
  },
});

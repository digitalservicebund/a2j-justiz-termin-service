import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./participant";
import CreateTerminParticipant from "./participant";
import { emptyParticipant, participantMessages } from "./participant.schema";

const page = { user: judge, cancelHref: "/overview/new?entwurf=kitchen-sink-draft" };
const path = "/overview/:appointmentId/verfahrensbeteiligte/:participantId";
const tooMany = "Fehler: Höchstzahl erreicht";

// A person added with the SAFE-ID: "Person mit SAFE-ID hinzufügen" on the draft form, or editing a
// person who has a SAFE-ID.
const safeId = { ...page, method: "safe-id" as const };
const newSafeId = { ...safeId, values: emptyParticipant };
const fixtureSafeId = "DE.Example.00000000-0000-4000-8000-000000000001.0001";

export const participantSafeIdEntry = kitchenSinkEntry<typeof route>({
  id: "verfahrensbeteiligte-safe-id",
  title: "Terminumfrage erstellen: Person mit SAFE-ID",
  path,
  figma: figma("2929-133340"),
  Component: CreateTerminParticipant,
  states: {
    neu: {
      title: "Neue Person",
      status: { kind: "designed" },
      loaderData: newSafeId,
    },
    aendern: {
      title: "Person ändern",
      status: { kind: "needs-design" },
      loaderData: { ...safeId, values: { contact: fixtureSafeId, name: "Person B" } },
    },
    "ohne-angaben": {
      title: "Fehler: Keine SAFE-ID",
      status: { kind: "needs-design" },
      loaderData: newSafeId,
      actionData: {
        values: emptyParticipant,
        errors: { contact: participantMessages.safeIdRequired },
      },
    },
    "ungueltige-safe-id": {
      title: "Fehler: Ungültige SAFE-ID",
      status: { kind: "needs-design" },
      loaderData: newSafeId,
      actionData: {
        values: { ...emptyParticipant, contact: "DE.Example.a1" },
        errors: { contact: participantMessages.safeIdInvalid },
      },
    },
    "zu-viele": {
      title: tooMany,
      status: { kind: "needs-design" },
      loaderData: newSafeId,
      actionData: {
        values: { ...emptyParticipant, contact: fixtureSafeId },
        errors: { contact: participantMessages.tooManyParticipants },
      },
    },
  },
});

// A person added with the e-mail address: "Person mit E-Mail-Adresse hinzufügen" on the draft form,
// or editing a person without a SAFE-ID.
const email = { ...page, method: "e-mail" as const };
const newEmail = { ...email, values: emptyParticipant };

export const participantEmailEntry = kitchenSinkEntry<typeof route>({
  id: "verfahrensbeteiligte-e-mail",
  title: "Terminumfrage erstellen: Person mit E-Mail-Adresse",
  path,
  figma: figma("2486-252249"),
  Component: CreateTerminParticipant,
  states: {
    neu: {
      title: "Neue Person",
      status: { kind: "designed" },
      loaderData: newEmail,
    },
    aendern: {
      title: "Person ändern",
      status: { kind: "needs-design" },
      loaderData: { ...email, values: { contact: "person.b@example.com", name: "Person B" } },
    },
    "ohne-angaben": {
      title: "Fehler: Keine E-Mail-Adresse",
      figma: figma("2486-252526"),
      status: { kind: "designed" },
      loaderData: newEmail,
      actionData: {
        values: emptyParticipant,
        errors: { contact: participantMessages.emailRequired },
      },
    },
    "ungueltige-adresse": {
      title: "Fehler: Ungültige E-Mail-Adresse",
      figma: figma("2570-100188"),
      status: { kind: "designed" },
      loaderData: newEmail,
      actionData: {
        values: { ...emptyParticipant, contact: "person.b@" },
        errors: { contact: participantMessages.emailInvalid },
      },
    },
    "zu-viele": {
      title: tooMany,
      status: { kind: "needs-design" },
      loaderData: newEmail,
      actionData: {
        values: { ...emptyParticipant, contact: "person.b@example.com" },
        errors: { contact: participantMessages.tooManyParticipants },
      },
    },
  },
});

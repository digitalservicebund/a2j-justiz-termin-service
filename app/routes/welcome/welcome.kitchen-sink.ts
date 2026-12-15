import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, guestEmail, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./welcome";
import Welcome from "./welcome";

const signedOut = { user: null, invalidLink: false };

// The pilot notice says „Erprobung“; most Figma nodes still say „Testphase“.
const PILOT_TEXT = "Pilot-Hinweis „Erprobung“ statt „Testphase“";
const differsInPilotText = { kind: "differs", reason: PILOT_TEXT } as const;

export const welcomeEntry = kitchenSinkEntry<typeof route>({
  id: "startseite",
  title: "Startseite",
  path: "/",
  figma: figma("2330-80713"),
  Component: Welcome,
  states: {
    abgemeldet: {
      title: "Abgemeldet",
      status: differsInPilotText,
      loaderData: signedOut,
    },
    "link-gesendet": {
      title: "Anmelde-Link gesendet",
      figma: figma("2632-74731"),
      status: { kind: "designed" },
      loaderData: signedOut,
      actionData: { sent: true, email: guestEmail },
    },
    "ungueltige-adresse": {
      title: "Ungültige E-Mail-Adresse",
      figma: figma("2635-155459"),
      status: differsInPilotText,
      loaderData: signedOut,
      actionData: { invalidEmail: true, email: "guest.c@" },
    },
    "nicht-freigegeben": {
      title: "Adresse nicht freigegeben",
      figma: figma("2635-156981"),
      status: differsInPilotText,
      loaderData: signedOut,
      actionData: { notAllowed: true, email: guestEmail },
    },
    "anmeldung-gestoert": {
      title: "Anmeldung derzeit nicht möglich",
      status: { kind: "needs-design" },
      loaderData: signedOut,
      actionData: {
        error: "Die Anmeldung ist derzeit nicht möglich. Bitte versuchen Sie es später erneut.",
        email: guestEmail,
      },
    },
    "link-abgelaufen": {
      title: "Anmelde-Link abgelaufen",
      figma: figma("2635-157595"),
      status: { kind: "differs", reason: `E-Mail-Feld leer statt vorausgefüllt; ${PILOT_TEXT}` },
      loaderData: { user: null, invalidLink: true },
    },
    angemeldet: {
      title: "Angemeldet",
      figma: figma("2635-142579"),
      status: {
        kind: "differs",
        reason: `Kopfzeile einzeilig statt Anmeldung unter den Sprach-Links; ${PILOT_TEXT}`,
      },
      loaderData: { user: judge, invalidLink: false },
    },
  },
});

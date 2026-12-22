import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, guestEmail, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./welcome";
import Welcome from "./welcome";

const signedOut = { user: null, invalidLink: false, tooManyRequests: false };

// The pilot notice says „Erprobung“; most Figma nodes still say „Testphase“.
const PILOT_TEXT = "Pilot-Hinweis „Erprobung“ statt „Testphase“";
const differsInPilotText = { kind: "differs", reason: PILOT_TEXT } as const;

const TOO_MANY_REQUESTS =
  "Es wurden zu viele Anfragen gestellt. Bitte versuchen Sie es in einigen Minuten erneut.";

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
      title: "Anmelde-Link angefordert",
      figma: figma("2632-74731"),
      status: {
        kind: "differs",
        reason:
          "Gleiche Antwort für jede Adresse, ohne zu sagen, ob ein Link versendet wurde, mit dem Pilot-Hinweis (ADR 16); „Adresse nicht freigegeben“ (2635-156981) entfällt damit",
      },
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
    "zu-viele-anfragen": {
      title: "Zu viele Anfragen",
      status: { kind: "needs-design" },
      loaderData: signedOut,
      actionData: { error: TOO_MANY_REQUESTS, email: guestEmail },
    },
    "zu-viele-klicks": {
      title: "Anmelde-Link zu oft geöffnet",
      status: { kind: "needs-design" },
      loaderData: { ...signedOut, tooManyRequests: true },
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
      loaderData: { ...signedOut, invalidLink: true },
    },
    angemeldet: {
      title: "Angemeldet",
      figma: figma("2635-142579"),
      status: {
        kind: "differs",
        reason: `Kopfzeile einzeilig statt Anmeldung unter den Sprach-Links; ${PILOT_TEXT}`,
      },
      loaderData: { user: judge, invalidLink: false, tooManyRequests: false },
    },
  },
});

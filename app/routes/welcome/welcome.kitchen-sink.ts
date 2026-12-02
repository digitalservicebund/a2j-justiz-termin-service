import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, guestEmail, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./welcome";
import Welcome from "./welcome";

const signedOut = { user: null, invalidLink: false };

// What every state of the page shows differently from its frame.
const ablauf =
  "„Der Ablauf“ mit Symbolen statt Nummern und auf grauem statt weißem Grund; Schritte „Terminumfrage“ statt „Terminanfrage“ und „Verfügbarkeit“ statt „Verfügbarkeiten“; Footer „Umsetzung und Betrieb“ statt „Umsetzung und Betrieb durch“";

export const welcomeEntry = kitchenSinkEntry<typeof route>({
  id: "startseite",
  title: "Startseite",
  path: "/",
  figma: figma("2330-80713"),
  Component: Welcome,
  states: {
    abgemeldet: {
      title: "Abgemeldet",
      status: { kind: "differs", reason: `Pilot-Hinweis zugeklappt statt aufgeklappt; ${ablauf}` },
      loaderData: signedOut,
    },
    "link-gesendet": {
      title: "Anmelde-Link gesendet",
      figma: figma("2632-74731"),
      status: { kind: "differs", reason: ablauf },
      loaderData: signedOut,
      actionData: { sent: true, email: guestEmail },
    },
    "ungueltige-adresse": {
      title: "Ungültige E-Mail-Adresse",
      figma: figma("2635-155459"),
      status: { kind: "differs", reason: ablauf },
      loaderData: signedOut,
      actionData: { invalidEmail: true, email: "guest.c@" },
    },
    "nicht-freigegeben": {
      title: "Adresse nicht freigegeben",
      figma: figma("2635-156981"),
      status: { kind: "differs", reason: ablauf },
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
      status: {
        kind: "differs",
        reason: `Button „Anmelden“ statt „Anmelde-Link anfordern“; E-Mail-Feld leer statt vorausgefüllt; ${ablauf}`,
      },
      loaderData: { user: null, invalidLink: true },
    },
    angemeldet: {
      title: "Angemeldet",
      figma: figma("2635-142579"),
      status: {
        kind: "differs",
        reason: `Primärer Button „Verhandlungstermin-Finder“ statt Link „Zum Verhandlungstermin-Finder“; Kopfzeile einzeilig statt Anmeldung unter den Sprach-Links; ${ablauf}`,
      },
      loaderData: { user: judge, invalidLink: false },
    },
  },
});

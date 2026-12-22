import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";

import type * as route from "./cookie-settings";
import CookieSettings, { CONSENT_MISSING } from "./cookie-settings";

// The page has no design yet, and its text still has to be agreed with data protection.
const status = { kind: "needs-design", reason: "Text mit dem Datenschutz abstimmen" } as const;

export const cookieSettingsEntry = kitchenSinkEntry<typeof route>({
  id: "cookie-einstellungen",
  title: "Cookie-Einstellungen",
  path: "/cookie-einstellungen",
  Component: CookieSettings,
  states: {
    "ohne-antwort": {
      title: "Ohne Antwort",
      status,
      loaderData: { consent: undefined, saved: false },
    },
    gespeichert: {
      title: "Gespeichert",
      status,
      loaderData: { consent: true, saved: true },
    },
    fehler: {
      title: "Keine Antwort gewählt",
      status,
      loaderData: { consent: undefined, saved: false },
      actionData: { error: CONSENT_MISSING },
    },
  },
});

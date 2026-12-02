import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./subscribe";
import CalendarSubscribe from "./subscribe";

const feedUrl = "https://example.com/verhandlungstermin-finder/api/calendars/token-a/feed.ics";
const page = { user: judge, feedUrl, webcalUrl: feedUrl.replace(/^https:/, "webcal:") };

// What both states show differently from their frames.
const common =
  "Seitenleiste mit zusätzlichem Punkt „Kalender“; Footer „Umsetzung und Betrieb“ statt „Umsetzung und Betrieb durch“";

// The frame with the guides open (2649-211566) has no state here: the guides are <details> that the
// page always renders closed.
export const calendarSubscribeEntry = kitchenSinkEntry<typeof route>({
  id: "kalender-abonnieren",
  title: "Kalender abonnieren",
  path: "/kalender-abonnieren",
  figma: figma("2724-124700"),
  Component: CalendarSubscribe,
  states: {
    "anleitungen-zu": {
      title: "Anleitungen zugeklappt",
      status: {
        kind: "differs",
        reason: `Drei Anleitungen (Outlook, Apple, Google) statt vier: kein „Klassisches Outlook-Programm“ und „Neues Outlook-Programm oder Outlook im Browser“, nur „Outlook“; Vorteil „automatisch hinzugefügt“ statt „hinzugefügt“; ${common}`,
      },
      loaderData: { ...page, openedInBrowser: false },
    },
    "im-browser-geoeffnet": {
      title: "Kalender-Link im Browser geöffnet",
      figma: figma("2798-122997"),
      status: {
        kind: "differs",
        reason: `Tippfehler „hinzugefügt aktualisiert“ korrigiert; ${common}`,
      },
      loaderData: { ...page, openedInBrowser: true },
    },
  },
});

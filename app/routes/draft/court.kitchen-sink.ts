import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./court";
import CreateTerminCourt from "./court";

const groups = [
  {
    label: "Land X",
    courts: [
      { code: "X", name: "Court X" },
      { code: "Y", name: "Court Y" },
      { code: "Z", name: "Court Z" },
    ],
  },
];

const page = { user: judge, cancelHref: "/overview/new?entwurf=kitchen-sink-draft", groups };

export const courtEntry = kitchenSinkEntry<typeof route>({
  id: "gericht",
  title: "Terminumfrage erstellen: Gericht",
  path: "/overview/:appointmentId/gericht",
  Component: CreateTerminCourt,
  states: {
    "mit-standardgericht": {
      title: "Mit Standardgericht",
      status: { kind: "needs-design" },
      loaderData: { ...page, courtCode: "X", hasDefaultCourt: true },
    },
    "ohne-standardgericht": {
      title: "Ohne Standardgericht",
      status: { kind: "needs-design" },
      loaderData: { ...page, courtCode: null, hasDefaultCourt: false },
    },
    "ohne-auswahl": {
      title: "Fehler: Kein Gericht ausgewählt",
      status: { kind: "needs-design" },
      loaderData: { ...page, courtCode: null, hasDefaultCourt: false },
      actionData: { courtCode: "", error: courtMessages.required },
    },
  },
});

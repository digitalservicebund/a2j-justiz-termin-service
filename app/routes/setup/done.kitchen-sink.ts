import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./done";
import SetupDone from "./done";

export const setupDoneEntry = kitchenSinkEntry<typeof route>({
  id: "einrichtung-abgeschlossen",
  title: "Einrichtung abgeschlossen",
  path: "/einrichtung/abgeschlossen",
  figma: figma("2649-195197"),
  Component: SetupDone,
  states: {
    abgeschlossen: {
      title: "Einrichtung abgeschlossen",
      status: { kind: "designed" },
      loaderData: { user: judge },
    },
  },
});

import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import { NotFoundPage } from "./NotFoundPage";

// Not a route: the root ErrorBoundary shows this page for every 404.
export const notFoundEntry = kitchenSinkEntry<{ default: typeof NotFoundPage }>({
  id: "nicht-gefunden",
  title: "Seite nicht gefunden (404)",
  path: "/*",
  figma: figma("2173-114615"),
  Component: NotFoundPage,
  states: {
    standard: {
      title: "Nicht gefunden",
      status: {
        kind: "differs",
        reason:
          "„Terminumfrage“ statt „Terminanfrage“ in Überschrift und Text; Footer „Umsetzung und Betrieb“ statt „Umsetzung und Betrieb durch“",
      },
      loaderData: undefined as never,
    },
  },
});

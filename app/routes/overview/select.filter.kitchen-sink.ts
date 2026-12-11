import { selectPath } from "~/lib/web/paths";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma } from "~/routes/kitchen-sink/fixtures";

import {
  appointment,
  appointmentId,
  guestC,
  judge,
  personA,
  personB,
  personD,
} from "./answers.kitchen-sink-fixtures";
import { whoIs } from "./people";
import { reviewMessages } from "./review.schema";
import type * as route from "./select.filter";
import ReviewFilters from "./select.filter";

const base = {
  user: judge,
  appointment,
  people: [personA, personB, guestC, personD].map((person) => ({
    id: person.id,
    label: whoIs(person),
    checked: true,
  })),
  timeOfDay: "any" as const,
  hasSitzungstage: true,
  sitzungstageOnly: true,
  duration: { hours: "", minutes: "" },
  error: null,
  action: selectPath(appointmentId),
  overviewSearch: "",
};

const differs = [
  "Mindestdauer ohne Vorgabe (leer) statt 1:30",
  "„Keine Präferenz“ statt „Kein Präferenz“ beim Wochentag",
  "Mindestdauer mit „Stunden“ und „Minuten“, da es eine Dauer ist",
  "Personen ohne Namen mit E-Mail-Adresse oder SAFE-ID; Personen über den allgemeinen Link stehen am Ende",
  "Breadcrumb „Übersicht › Terminanfrage › Zeitfenster überprüfen“",
  deadlineDiffers,
];

export const reviewFiltersEntry = kitchenSinkEntry<typeof route>({
  id: "zeitfenster-filter",
  title: "Zeitfenster überprüfen: Filter",
  path: "/overview/:appointmentId/select/filter",
  figma: figma("2687-254815"),
  Component: ReviewFilters,
  states: {
    standard: {
      title: "Vorgaben",
      status: { kind: "differs", reason: differs.join("; ") },
      loaderData: base,
    },
    "ohne-sitzungstage": {
      title: "Ohne Sitzungstage",
      status: {
        kind: "differs",
        reason: [
          "Ohne „Wochentag“, da die Richterin keine Sitzungstage angegeben hat",
          ...differs,
        ].join("; "),
      },
      loaderData: { ...base, hasSitzungstage: false },
    },
    "mindestdauer-ungueltig": {
      title: "Fehler: Mindestdauer ungültig",
      status: { kind: "needs-design" },
      loaderData: {
        ...base,
        people: base.people.map((person, index) => ({ ...person, checked: index !== 1 })),
        timeOfDay: "morning",
        duration: { hours: "1", minutes: "75" },
        error: reviewMessages.duration,
      },
    },
  },
});

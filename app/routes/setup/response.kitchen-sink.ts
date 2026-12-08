import { responseWorkingDaysMessage } from "~/core/domain/response-deadline";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./response";
import SetupResponseDeadline from "./response";

const reason =
  "„Werktagen“ statt „Tagen“ in Überschrift und Feld: Wochenenden und Feiertage am Gericht zählen nicht mit; eigener Einleitungstext statt des Textes zu Erinnerungen und Benachrichtigungen, die noch nicht verschickt werden; Buttons „−“ und „+“ erst mit JavaScript, ohne ist es ein Zahlenfeld; Voreinstellung 5";

export const setupResponseEntry = kitchenSinkEntry<typeof route>({
  id: "einrichtung-rueckmeldedatum",
  title: "Einrichtung: Rückmeldedatum",
  path: "/einrichtung/rueckmeldedatum",
  figma: figma("2973-140921"),
  Component: SetupResponseDeadline,
  states: {
    voreinstellung: {
      title: "Voreinstellung",
      status: { kind: "differs", reason },
      loaderData: { user: judge, responseWorkingDays: 5 },
    },
    fehler: {
      title: "Ungültige Zahl",
      status: { kind: "needs-design", reason: "Figma zeigt keinen Fehler für das Feld" },
      loaderData: { user: judge, responseWorkingDays: 5 },
      actionData: { responseWorkingDays: { value: "61", problem: responseWorkingDaysMessage } },
    },
  },
});

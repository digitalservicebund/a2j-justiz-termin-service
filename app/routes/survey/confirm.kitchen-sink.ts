import { parseWindowKey } from "~/core/domain/availability";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./confirm";
import SurveyConfirm from "./confirm";
import { describeAnswers } from "./schema";
import { filledValues, offeredWindows } from "./survey.kitchen-sink";

const values = filledValues("Guest C");
const availability = values.available.map(parseWindowKey).filter((window) => window !== undefined);

const differs =
  "Ohne Abschnitt „Abwesenheiten“; zusätzlich „Gericht“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Tage mit Wochentag";

const review = {
  values,
  needsName: false,
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  name: "Guest C",
  answers: describeAnswers(offeredWindows, availability),
  none: false,
};

export const surveyConfirmEntry = kitchenSinkEntry<typeof route>({
  id: "anfrage-zusammenfassung",
  title: "Anfrage: Zusammenfassung",
  path: "/anfrage/:token/zusammenfassung",
  figma: figma("2305-185906"),
  Component: SurveyConfirm,
  states: {
    persoenlich: {
      title: "Persönlicher Link",
      status: { kind: "differs", reason: differs },
      loaderData: review,
    },
    "mit-name": {
      title: "Allgemeiner Link, mit Name",
      figma: figma("2330-77450"),
      status: {
        kind: "differs",
        reason: `${differs}; Abschnitt „Ihre Daten“ statt „Persönliche Daten“; „Name“ statt „Vor- und Nachname“`,
      },
      loaderData: { ...review, needsName: true },
    },
    "link-voll": {
      title: "Allgemeiner Link voll",
      status: { kind: "needs-design" },
      loaderData: { ...review, needsName: true },
      actionData: { full: true },
    },
    "kein-zeitfenster-passt": {
      title: "Kein Zeitfenster passt",
      status: { kind: "needs-design" },
      loaderData: {
        ...review,
        values: { ...values, available: [], none: true },
        answers: describeAnswers(offeredWindows, []),
        none: true,
      },
    },
  },
});

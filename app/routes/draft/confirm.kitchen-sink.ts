import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./confirm";
import CreateTerminConfirm from "./confirm";
import { draftParticipants, draftSlotInputs, slotInput } from "./draft.kitchen-sink";

const values = {
  aktenzeichen: "574 C 2/99",
  minDurationMinutes: 30,
  courtCode: "X",
  slots: draftSlotInputs,
  responseDeadline,
};
const page = {
  user: judge,
  values,
  court: "Court X",
  participants: draftParticipants,
  holidays: {},
};

const common =
  "Ohne „Alle einblenden“ und „Alle ausblenden“; zusätzlich „Mindestdauer“ und „Gericht“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Verfahrensbeteiligte als Aufzählung mit SAFE-ID und Name, nicht fett; Datum mit Wochentag; Button „Terminanfrage erstellen“ statt „Terminanfrage erstellen“";

export const confirmEntry = kitchenSinkEntry<typeof route>({
  id: "terminanfrage-pruefen",
  title: "Terminanfrage erstellen: Angaben prüfen",
  path: "/overview/:appointmentId/confirm",
  figma: figma("2305-182629"),
  Component: CreateTerminConfirm,
  states: {
    zusammenfassung: {
      title: "Zusammenfassung",
      status: { kind: "differs", reason: common },
      loaderData: page,
    },
    "ohne-beteiligte": {
      title: "Ohne Verfahrensbeteiligte",
      status: { kind: "needs-design" },
      loaderData: { ...page, participants: [] },
    },
    feiertag: {
      title: "Zeitfenster an einem Feiertag",
      status: { kind: "needs-design" },
      loaderData: {
        ...page,
        values: {
          ...values,
          slots: [slotInput("2099-01-01", "10:00", "12:00"), ...draftSlotInputs.slice(1)],
        },
        holidays: { "2099-01-01": { name: "Neujahr", certain: true } },
      },
    },
    "rueckmeldedatum-vor-zeitfenstern": {
      title: "Zeitfenster vor dem Ende des Rückmeldedatums",
      status: {
        kind: "needs-design",
        reason:
          "Warnung über den Zeitfenstern im Stil der Feiertagswarnung und Hinweis an jedem Tag, an dem Zeitfenster vor dem Ende des Rückmeldedatums beginnen",
      },
      loaderData: { ...page, values: { ...values, responseDeadline: "2099-01-19" } },
    },
  },
});

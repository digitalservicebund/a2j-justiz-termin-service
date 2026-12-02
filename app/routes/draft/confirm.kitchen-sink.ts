import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./confirm";
import CreateTerminConfirm from "./confirm";
import { draftParticipants, draftSlotInputs, slotInput } from "./draft.kitchen-sink";

const values = {
  aktenzeichen: "574 C 2/99",
  minDurationMinutes: 30,
  courtCode: "X",
  slots: draftSlotInputs,
};
const page = {
  user: judge,
  values,
  court: "Court X",
  participants: draftParticipants,
  holidays: {},
};

const common =
  "Ohne „Alle einblenden“ und „Alle ausblenden“; „Mindestdauer“ und „Gericht“ statt „Rückmeldung spätestens am“; Verfahrensbeteiligte als Aufzählung mit SAFE-ID und Name, nicht fett; Datum mit Wochentag; Button „Terminumfrage erstellen“ statt „Terminanfrage erstellen“";

export const confirmEntry = kitchenSinkEntry<typeof route>({
  id: "terminumfrage-pruefen",
  title: "Terminumfrage erstellen: Angaben prüfen",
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
  },
});

import { formatRangeLong } from "~/core/domain/time/format";
import { startTimePath } from "~/lib/web/paths";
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
  slots,
} from "./answers.kitchen-sink-fixtures";
import type * as route from "./slot-answers";
import SlotAnswers from "./slot-answers";

const [first] = slots as [(typeof slots)[number]];

const base = {
  user: judge,
  appointment,
  title: formatRangeLong(first),
  people: [
    { ...personA, status: "Verfügbar" },
    { ...personB, status: "Nicht verfügbar" },
    { ...guestC, status: "Nicht verfügbar" },
    { ...personD, status: "Verfügbar" },
  ],
  select: startTimePath(appointmentId, `fenster=${first.id}&wochentag=alle`),
};

const reason = [
  "Keine Unterteilung (Sub-Slots); Dauer entfernt; offene Frage an das Design",
  "Eine Tabelle für das ganze Zeitfenster mit einem Button „Termin auswählen“, der die Startzeit des ersten übrigen Zeitraums in diesem Zeitfenster öffnet",
  "Spalte „SAFE-ID / E-Mail-Adresse“ statt „E-Mail-Adresse“, da Verfahrensbeteiligte auch eine SAFE-ID haben können",
  deadlineDiffers,
].join("; ");

export const slotAnswersEntry = kitchenSinkEntry<typeof route>({
  id: "zeitfenster-rueckmeldungen",
  title: "Zeitfenster: Rückmeldungen",
  path: "/overview/:appointmentId/zeitfenster/:slotId/rueckmeldungen",
  figma: figma("3023-146374"),
  Component: SlotAnswers,
  states: {
    offen: {
      title: "Offen, Termin auswählbar",
      figma: figma("3023-146374"),
      status: { kind: "differs", reason },
      loaderData: base,
    },
    "nicht-alle": {
      title: "Offen, nicht alle haben Zeit",
      status: {
        kind: "needs-design",
        reason:
          "Statt „Termin auswählen“ der Hinweis „In diesem Zeitfenster haben nicht alle Verfahrensbeteiligten Zeit.“",
      },
      loaderData: { ...base, select: "ruledOut" },
    },
    abgeschlossen: {
      title: "Termin bestätigt oder kein Zeitfenster passt",
      status: { kind: "needs-design", reason: "Ohne „Termin auswählen“" },
      loaderData: { ...base, select: "closed" },
    },
    "keine-rueckmeldung": {
      title: "Noch keine Rückmeldung",
      status: { kind: "needs-design" },
      loaderData: {
        ...base,
        people: [personA, personB, guestC].map((person) => ({
          ...person,
          status: "Keine Rückmeldung",
        })),
      },
    },
  },
});

import type { AnsweredSlot, FeedAppointment } from "~/core/domain/availability";
import type { TimeRange } from "~/core/domain/time/time-range";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./agenda";
import Agenda from "./agenda";
import { buildAgenda } from "./agenda-days";

// Berlin is UTC+1 in January.
const range = (date: string, from: string, to: string) => ({
  start: Temporal.Instant.from(`${date}T${from}:00+01:00`),
  end: Temporal.Instant.from(`${date}T${to}:00+01:00`),
});

// A slot that Person A and Person B answered: both are available for `left` only.
const slot = (id: string, times: TimeRange, left: TimeRange[]): AnsweredSlot => ({
  id,
  ...times,
  responses: ["Person A", "Person B"].map((name, index) => ({
    participantId: `p${index}`,
    name,
    available: left.length > 0,
    windows: left,
  })),
  remaining: left,
});

const appointments: FeedAppointment[] = [
  {
    id: "a1",
    aktenzeichen: "574 C 1/99",
    courtCode: null,
    calendarSequence: 0,
    confirmed: null,
    slots: [
      // Split into a tentative part and a cancelled one.
      slot("s1", range("2099-01-05", "09:00", "12:00"), [range("2099-01-05", "09:00", "10:30")]),
      // Ruled out entirely.
      slot("s2", range("2099-01-07", "13:00", "15:00"), []),
    ],
  },
  {
    id: "a2",
    aktenzeichen: "574 C 2/99",
    courtCode: null,
    calendarSequence: 1,
    confirmed: { slotId: "s3", ...range("2099-01-05", "14:00", "15:00") },
    slots: [slot("s3", range("2099-01-05", "13:00", "16:00"), [])],
  },
];

const now = Temporal.Instant.from("2099-01-01T08:00:00+01:00");

export const agendaEntry = kitchenSinkEntry<typeof route>({
  id: "kalender",
  title: "Kalender",
  path: "/kalender",
  Component: Agenda,
  states: {
    termine: {
      title: "Mit Terminen und Zeitfenstern",
      status: { kind: "needs-design" },
      loaderData: { user: judge, days: buildAgenda(appointments, now) },
    },
    leer: {
      title: "Keine Termine",
      status: { kind: "needs-design" },
      loaderData: { user: judge, days: [] },
    },
  },
});

import { formatSlotDate } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./draft";
import CreateTermin from "./draft";
import { MAX_PARTICIPANTS } from "./participant.schema";
import { messages, toDateInput, type SlotInput } from "./schema";

// Sample values shared by the entries of the pages that create a Terminanfrage.

export const draftParticipants = [
  { id: "p1", email: "person.a@example.com", safeId: null, name: null },
  { id: "p2", email: "person.b@example.com", safeId: null, name: "Person B" },
  {
    id: "p3",
    email: null,
    safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
    name: "Person C",
  },
  { id: "p4", email: null, safeId: null, name: "Guest D" },
];

// A slot as the form holds it: on a day of 2099 from one time to another.
export const slotInput = (date: string, start: string, end: string): SlotInput => {
  const [year = "", month = "", day = ""] = date.split("-");
  const [startHour = "", startMinute = ""] = start.split(":");
  const [endHour = "", endMinute = ""] = end.split(":");
  return { day, month, year, startHour, startMinute, endHour, endMinute };
};

export const draftSlotInputs: SlotInput[] = [
  slotInput("2099-01-14", "10:00", "14:00"),
  slotInput("2099-01-19", "09:00", "11:00"),
  slotInput("2099-01-19", "14:00", "17:00"),
  slotInput("2099-01-21", "15:30", "17:00"),
];

// The Rückmeldedatum of the sample draft: a Monday before the first slot.
export const draftResponseDeadline = Temporal.PlainDate.from("2099-01-12");

// A row of the table of time slots, as the loader describes it.
const slotRow = (input: SlotInput, index: number) => ({
  id: `s${index + 1}`,
  date: formatSlotDate(
    Temporal.PlainDate.from({
      year: Number(input.year),
      month: Number(input.month),
      day: Number(input.day),
    }),
  ),
  time: `${input.startHour}:${input.startMinute} bis ${input.endHour}:${input.endMinute}`,
  input,
});

const draft = {
  id: "kitchen-sink-draft",
  aktenzeichen: "574 C 2/99",
  participants: draftParticipants,
  slots: draftSlotInputs.map((input, index) => slotRow(input, index)),
};

// The court is not shown.
const empty = {
  user: judge,
  // Tuesday and Thursday are Sitzungstage, so the page offers to pick from them.
  sitzungstage: true,
  draft: null,
  responseDeadline: toDateInput(draftResponseDeadline),
  note: null,
};
const filled = { ...empty, draft };

export const draftEntry = kitchenSinkEntry<typeof route>({
  id: "terminanfrage-erstellen",
  title: "Terminanfrage erstellen",
  path: "/overview/new",
  figma: figma("2486-249177"),
  Component: CreateTermin,
  states: {
    leer: {
      title: "Leer",
      // The design of the Rückmeldedatum, with the proposed date already filled in.
      figma: figma("2929-134961"),
      status: {
        kind: "differs",
        reason:
          "graue Blöcke „Sie haben keine … hinzugefügt.“ statt nichts, solange eine Tabelle leer ist",
      },
      loaderData: empty,
    },
    ausgefuellt: {
      title: "Ausgefüllt",
      figma: figma("2972-159228"),
      status: {
        kind: "differs",
        reason: "Datum mit dem Wochentag am Ende",
      },
      loaderData: filled,
    },
    "rueckmeldedatum-wochenende": {
      title: "Rückmeldedatum an einem Wochenende",
      status: {
        kind: "needs-design",
        reason: "Hinweis unter dem Feld im Stil des Feiertagshinweises",
      },
      loaderData: {
        ...filled,
        responseDeadline: toDateInput(Temporal.PlainDate.from("2099-01-10")),
        note: { weekend: "Samstag" },
      },
    },
    "rueckmeldedatum-feiertag": {
      title: "Rückmeldedatum an einem Feiertag",
      status: {
        kind: "needs-design",
        reason: "Hinweis unter dem Feld im Stil des Feiertagshinweises",
      },
      loaderData: {
        ...filled,
        responseDeadline: toDateInput(Temporal.PlainDate.from("2099-01-01")),
        note: { holiday: { name: "Neujahr", certain: true } },
      },
    },
    "rueckmeldedatum-vergangenheit": {
      title: "Fehler: Rückmeldedatum in der Vergangenheit",
      figma: figma("2972-159229"),
      status: {
        kind: "differs",
        reason:
          "Figma zeigt den Fehler zusammen mit den Fehlern zu Aktenzeichen und Zeitfenstern eines leeren Formulars, hier bei sonst ausgefülltem Formular",
      },
      loaderData: filled,
      actionData: {
        draftId: null,
        aktenzeichen: "574 C 2/99",
        responseDeadline: toDateInput(Temporal.PlainDate.from("2020-01-13")),
        errors: { responseDeadline: messages.responseDeadlinePast, rows: {} },
      },
    },
    "rueckmeldedatum-ungueltig": {
      title: "Fehler: Rückmeldedatum ungültig",
      status: { kind: "needs-design" },
      loaderData: filled,
      actionData: {
        draftId: null,
        aktenzeichen: "574 C 2/99",
        responseDeadline: { day: "31", month: "2", year: "2099" },
        errors: { responseDeadline: messages.date, rows: {} },
      },
    },
    "rueckmeldedatum-fehlt": {
      title: "Fehler: Rückmeldedatum fehlt",
      status: { kind: "needs-design" },
      loaderData: filled,
      actionData: {
        draftId: null,
        aktenzeichen: "574 C 2/99",
        responseDeadline: { day: "", month: "", year: "" },
        errors: { responseDeadline: messages.responseDeadlineRequired, rows: {} },
      },
    },
    "hoechstzahl-personen": {
      title: "Höchstzahl der Verfahrensbeteiligten erreicht",
      status: {
        kind: "needs-design",
        reason:
          "Beide Buttons zum Hinzufügen einer Person sind deaktiviert, ein Hinweis darunter nennt die Höchstzahl",
      },
      loaderData: {
        ...filled,
        draft: {
          ...draft,
          participants: Array.from({ length: MAX_PARTICIPANTS }, (_, index) => ({
            id: `p${index + 1}`,
            email: `person.${index + 1}@example.com`,
            safeId: null,
            name: null,
          })),
        },
      },
    },
    "ohne-aktenzeichen": {
      title: "Fehler: Nichts eingegeben, Rückmeldedatum in der Vergangenheit",
      figma: figma("2972-158806"),
      status: {
        kind: "differs",
        reason:
          "graue Blöcke „Sie haben keine … hinzugefügt.“ statt nichts, solange eine Tabelle leer ist",
      },
      loaderData: empty,
      actionData: {
        draftId: null,
        aktenzeichen: "",
        responseDeadline: { day: "14", month: "12", year: "2020" },
        errors: {
          aktenzeichen: messages.aktenzeichenRequired,
          slots: messages.tooFewSlots,
          responseDeadline: messages.responseDeadlinePast,
          rows: {},
        },
      },
    },
    "zu-wenige-zeitfenster": {
      title: "Fehler: Zu wenige Zeitfenster",
      status: { kind: "needs-design" },
      loaderData: { ...filled, draft: { ...draft, slots: [] } },
      actionData: {
        draftId: null,
        aktenzeichen: "574 C 2/99",
        responseDeadline: toDateInput(draftResponseDeadline),
        errors: { slots: messages.tooFewSlots, rows: {} },
      },
    },
    "fehler-in-zeitfenstern": {
      title: "Fehler in Zeitfenstern",
      status: { kind: "needs-design" },
      loaderData: {
        ...filled,
        draft: {
          ...draft,
          slots: [
            slotRow(slotInput("2099-01-14", "10:00", "14:00"), 0),
            slotRow(slotInput("2099-01-14", "12:00", "16:00"), 1),
            slotRow(slotInput("2099-01-21", "17:00", "15:30"), 2),
          ],
        },
      },
      actionData: {
        draftId: null,
        aktenzeichen: "574 C 2/99",
        responseDeadline: toDateInput(draftResponseDeadline),
        errors: {
          rows: {
            1: { overlap: messages.overlap(1) },
            2: { range: messages.range },
          },
        },
      },
    },
  },
});

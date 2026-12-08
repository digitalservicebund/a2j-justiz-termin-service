import type { Holiday } from "~/core/domain/court/holidays.server";
import { formatCalendarDate } from "~/core/domain/time/format";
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
export const draftResponseDeadline = "2099-01-12";

// A row of the table of time slots, as the loader describes it.
const slotRow = (
  input: SlotInput,
  index: number,
  holiday: Holiday | null = null,
  beforeDeadline = false,
) => ({
  id: `s${index + 1}`,
  date: formatCalendarDate(Number(input.year), Number(input.month), Number(input.day)),
  time: `${input.startHour}:${input.startMinute} bis ${input.endHour}:${input.endMinute}`,
  holiday,
  beforeDeadline,
  input,
});

const court = { code: "X", name: "Court X" };

const draft = {
  id: "kitchen-sink-draft",
  aktenzeichen: "574 C 2/99",
  minDurationMinutes: 30,
  participants: draftParticipants,
  slots: draftSlotInputs.map((input, index) => slotRow(input, index)),
};

// The judge switched on the pilot feature "min-duration", as in the design.
const empty = {
  user: judge,
  minDurationEnabled: true,
  draft: null,
  court,
  responseDeadline: toDateInput(draftResponseDeadline),
  note: null,
};
const filled = { ...empty, draft };
// Only administrators assign courts; a judge without one cannot go on.
const withoutCourt = { ...empty, court: null };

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
          "Zusätzliches Feld „Mindestdauer der Verhandlung in Minuten“ und Gericht als Text (von der Administration zugeordnet); Hinweis „bis 23:59 Uhr“ unter dem Rückmeldedatum",
      },
      loaderData: empty,
    },
    ausgefuellt: {
      title: "Ausgefüllt",
      figma: figma("2972-159228"),
      status: {
        kind: "differs",
        reason:
          "Zusätzliches Feld „Mindestdauer der Verhandlung in Minuten“ und Gericht als Text (von der Administration zugeordnet); Hinweis „bis 23:59 Uhr“ unter dem Rückmeldedatum; Datum mit Wochentag",
      },
      loaderData: filled,
    },
    "ohne-mindestdauer": {
      title: "Ohne Pilotfunktion Mindestdauer",
      figma: figma("2929-134961"),
      status: {
        kind: "differs",
        reason:
          "Ohne Feld „Mindestdauer der Verhandlung in Minuten“: Die Mindestdauer ist eine Pilotfunktion, standardmäßig aus; Gericht als Text (von der Administration zugeordnet); Hinweis „bis 23:59 Uhr“ unter dem Rückmeldedatum",
      },
      loaderData: { ...empty, minDurationEnabled: false },
    },
    feiertag: {
      title: "Zeitfenster an einem Feiertag",
      status: { kind: "needs-design" },
      loaderData: {
        ...filled,
        draft: {
          ...draft,
          slots: [
            slotRow(slotInput("2099-01-01", "10:00", "12:00"), 0, {
              name: "Neujahr",
              certain: true,
            }),
            ...draft.slots.slice(1).map((slot, index) => ({ ...slot, id: `s${index + 2}` })),
          ],
        },
      },
    },
    "rueckmeldedatum-vor-zeitfenstern": {
      title: "Zeitfenster vor dem Ende des Rückmeldedatums",
      status: {
        kind: "needs-design",
        reason:
          "Warnung über den Zeitfenstern im Stil der Feiertagswarnung und Hinweis unter dem Datum jedes Zeitfensters, das vor dem Ende des Rückmeldedatums beginnt",
      },
      loaderData: {
        ...filled,
        responseDeadline: toDateInput("2099-01-19"),
        draft: {
          ...draft,
          slots: draftSlotInputs.map((input, index) =>
            slotRow(input, index, null, input.day <= "19"),
          ),
        },
      },
    },
    "rueckmeldedatum-wochenende": {
      title: "Rückmeldedatum an einem Wochenende",
      status: {
        kind: "needs-design",
        reason: "Hinweis unter dem Feld im Stil des Feiertagshinweises",
      },
      loaderData: {
        ...filled,
        responseDeadline: toDateInput("2099-01-10"),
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
        responseDeadline: toDateInput("2099-01-01"),
        note: { holiday: { name: "Neujahr", certain: true } },
      },
    },
    "rueckmeldedatum-vergangenheit": {
      title: "Fehler: Rückmeldedatum in der Vergangenheit",
      figma: figma("2972-159229"),
      status: {
        kind: "differs",
        reason:
          "Figma zeigt den Fehler zusammen mit den Fehlern zu Aktenzeichen und Zeitfenstern eines leeren Formulars, hier bei sonst ausgefülltem Formular; Hinweis „bis 23:59 Uhr“ unter dem Rückmeldedatum",
      },
      loaderData: filled,
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "30",
        responseDeadline: toDateInput("2020-01-13"),
        errors: { responseDeadline: messages.responseDeadlinePast, rows: {} },
      },
    },
    "rueckmeldedatum-ungueltig": {
      title: "Fehler: Rückmeldedatum ungültig",
      status: { kind: "needs-design" },
      loaderData: filled,
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "30",
        responseDeadline: { day: "31", month: "2", year: "2099" },
        errors: { responseDeadline: messages.date, rows: {} },
      },
    },
    "rueckmeldedatum-fehlt": {
      title: "Fehler: Rückmeldedatum fehlt",
      status: { kind: "needs-design" },
      loaderData: filled,
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "30",
        responseDeadline: { day: "", month: "", year: "" },
        errors: { responseDeadline: messages.responseDeadlineRequired, rows: {} },
      },
    },
    "ohne-gericht": {
      title: "Kein Gericht zugeordnet",
      status: { kind: "needs-design" },
      loaderData: withoutCourt,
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
      title: "Fehler: Aktenzeichen fehlt",
      figma: figma("2570-100513"),
      status: {
        kind: "differs",
        reason:
          "Zusätzliches Feld „Mindestdauer“ und Gericht; Hinweis „bis 23:59 Uhr“ unter dem Rückmeldedatum; Fehler zu fehlenden Zeitfenstern erscheint erst, wenn das Aktenzeichen ausgefüllt ist, und dann unter der Tabelle mit „mindestens zwei Zeitfenster“ statt „mindestens ein Zeitfenster“",
      },
      loaderData: empty,
      actionData: {
        aktenzeichen: "",
        minDuration: "30",
        responseDeadline: toDateInput(draftResponseDeadline),
        errors: { aktenzeichen: messages.aktenzeichenRequired, rows: {} },
      },
    },
    "fehlende-angaben": {
      title: "Fehler: Mindestdauer fehlt, kein Gericht zugeordnet",
      status: { kind: "needs-design" },
      loaderData: withoutCourt,
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "",
        responseDeadline: toDateInput(draftResponseDeadline),
        errors: {
          minDuration: messages.minDurationRequired,
          court: messages.courtRequired,
          rows: {},
        },
      },
    },
    "zu-wenige-zeitfenster": {
      title: "Fehler: Zu wenige Zeitfenster",
      status: { kind: "needs-design" },
      loaderData: { ...filled, draft: { ...draft, slots: draft.slots.slice(0, 1) } },
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "30",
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
          minDurationMinutes: 180,
          slots: [
            slotRow(slotInput("2099-01-14", "10:00", "14:00"), 0),
            slotRow(slotInput("2099-01-14", "12:00", "16:00"), 1),
            slotRow(slotInput("2099-01-21", "15:30", "17:00"), 2),
          ],
        },
      },
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "180",
        responseDeadline: toDateInput(draftResponseDeadline),
        errors: {
          rows: {
            1: { overlap: messages.overlap(1) },
            2: { range: messages.tooShort(180) },
          },
        },
      },
    },
  },
});

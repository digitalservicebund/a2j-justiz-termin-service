import type { Holiday } from "~/core/domain/court/holidays.server";
import { formatCalendarDate } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./draft";
import CreateTermin from "./draft";
import { messages, type SlotInput } from "./schema";

// Sample values shared by the entries of the pages that create a Terminumfrage.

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

// A row of the table of time slots, as the loader describes it.
const slotRow = (input: SlotInput, index: number, holiday: Holiday | null = null) => ({
  id: `s${index + 1}`,
  date: formatCalendarDate(Number(input.year), Number(input.month), Number(input.day)),
  time: `${input.startHour}:${input.startMinute} bis ${input.endHour}:${input.endMinute}`,
  holiday,
  input,
});

const court = { code: "X", name: "Court X" };
const courtGroups = [
  {
    label: "Land X",
    courts: [
      { code: "X", name: "Court X" },
      { code: "Y", name: "Court Y" },
      { code: "Z", name: "Court Z" },
    ],
  },
];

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
  groups: [],
  defaultCourt: "X",
};
const filled = { ...empty, draft };
// A judge without a default court picks the court in a dropdown.
const withoutCourt = { ...empty, court: null, groups: courtGroups, defaultCourt: null };

export const draftEntry = kitchenSinkEntry<typeof route>({
  id: "terminumfrage-erstellen",
  title: "Terminumfrage erstellen",
  path: "/overview/new",
  figma: figma("2486-249177"),
  Component: CreateTermin,
  states: {
    leer: {
      title: "Leer",
      figma: figma("2632-76039"),
      status: {
        kind: "differs",
        reason:
          "Zusätzliches Feld „Mindestdauer der Verhandlung in Minuten“ und Gericht mit Ändern-Button; Abschnitt „Rückmeldedatum“ fehlt; Überschrift „Geben Sie alle Verfahrensbeteiligten an“ statt „Optional: Verfahrensbeteiligte“ mit anderem Hinweistext; Spalte „SAFE-ID“ zusätzlich; Buttons „Person hinzufügen“ und „Zeitfenster hinzufügen“ unter statt über der Tabelle; Leertext „angegeben“ statt „hinzugefügt“",
      },
      loaderData: empty,
    },
    ausgefuellt: {
      title: "Ausgefüllt",
      status: {
        kind: "differs",
        reason:
          "Zusätzliches Feld „Mindestdauer der Verhandlung in Minuten“ und Gericht mit Ändern-Button; Abschnitt „Rückmeldedatum“ fehlt; Überschrift „Geben Sie alle Verfahrensbeteiligten an“ statt „Optional: Verfahrensbeteiligte“ mit anderem Hinweistext; Spalte „SAFE-ID“ zusätzlich; Buttons „Person hinzufügen“ und „Zeitfenster hinzufügen“ unter statt über der Tabelle; Datum mit Wochentag",
      },
      loaderData: filled,
    },
    "ohne-mindestdauer": {
      title: "Ohne Pilotfunktion Mindestdauer",
      figma: figma("2632-76039"),
      status: {
        kind: "differs",
        reason:
          "Ohne Feld „Mindestdauer der Verhandlung in Minuten“: Die Mindestdauer ist eine Pilotfunktion, standardmäßig aus; Gericht mit Ändern-Button; Abschnitt „Rückmeldedatum“ fehlt; Überschrift „Geben Sie alle Verfahrensbeteiligten an“ statt „Optional: Verfahrensbeteiligte“ mit anderem Hinweistext; Spalte „SAFE-ID“ zusätzlich; Buttons „Person hinzufügen“ und „Zeitfenster hinzufügen“ unter statt über der Tabelle; Leertext „angegeben“ statt „hinzugefügt“",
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
    "ohne-standardgericht": {
      title: "Ohne Standardgericht",
      status: { kind: "needs-design" },
      loaderData: withoutCourt,
    },
    "ohne-aktenzeichen": {
      title: "Fehler: Aktenzeichen fehlt",
      figma: figma("2570-100513"),
      status: {
        kind: "differs",
        reason:
          "Zusätzliches Feld „Mindestdauer“ und Gericht; Abschnitt „Rückmeldedatum“ fehlt; Fehler zu fehlenden Zeitfenstern erscheint erst, wenn das Aktenzeichen ausgefüllt ist, und dann unter der Tabelle mit „mindestens zwei Zeitfenster“ statt „mindestens ein Zeitfenster“; Buttons zum Hinzufügen unter statt über der Tabelle",
      },
      loaderData: empty,
      actionData: {
        aktenzeichen: "",
        minDuration: "30",
        courtCode: undefined,
        errors: { aktenzeichen: messages.aktenzeichenRequired, rows: {} },
      },
    },
    "fehlende-angaben": {
      title: "Fehler: Mindestdauer und Gericht fehlen",
      status: { kind: "needs-design" },
      loaderData: withoutCourt,
      actionData: {
        aktenzeichen: "574 C 2/99",
        minDuration: "",
        courtCode: "",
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
        courtCode: undefined,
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
        courtCode: undefined,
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

import { windowKey, type SlotWindow } from "~/core/domain/availability";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import { noOptionDiffers } from "./result.kitchen-sink";
import { groupWindows, messages, windowRows, type SurveyValues } from "./schema";
import type * as route from "./survey";
import Survey from "./survey";

// The windows the court offers: one on 14 January, two on 18 January, one on 21 January 2099.
const window = (slotId: string, start: string, end: string): SlotWindow => ({
  slotId,
  start: new Date(start),
  end: new Date(end),
});
export const offeredWindows = [
  window("s1", "2099-01-14T09:00:00Z", "2099-01-14T13:00:00Z"),
  window("s2", "2099-01-18T08:00:00Z", "2099-01-18T10:00:00Z"),
  window("s3", "2099-01-18T13:00:00Z", "2099-01-18T16:00:00Z"),
  window("s4", "2099-01-21T14:30:00Z", "2099-01-21T16:00:00Z"),
];
const [first, , third] = offeredWindows.map(windowKey);
const offers = offeredWindows.map((offer) => ({ id: windowKey(offer), ...offer }));
const days = groupWindows(offers);

// A guest available for the whole first and third window and for part of the second.
export const filledValues = (name = ""): SurveyValues => ({
  name,
  available: [
    first!,
    windowKey(window("s2", "2099-01-18T08:30:00Z", "2099-01-18T09:30:00Z")),
    third!,
  ],
  none: false,
});

// What every state of the form differs in from its frame.
const base = `${deadlineDiffers}; zusätzlicher Button „Abbrechen“; Breadcrumb „Terminumfrage“ statt „Terminanfrage“`;
const personalHeading = "Überschrift ohne „Ihren Namen“ (Design hat kein Namensfeld)";
const universalDiffers =
  "Überschrift ohne „Ihren Namen“; Feld „Ihr Name“ statt „Vor- und Nachname“";
const contradictionText =
  "Fehlertext „Sie können nicht zugleich …“ statt „Sie haben Zeitfenster ausgewählt, aber auch …“";

const empty: SurveyValues = { name: "", available: [], none: false };

const personal = {
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  needsName: false,
  days,
  cancelHref: "#",
  proposedWindows: [],
  values: empty,
};
const universal = { ...personal, needsName: true };

export const surveyEntry = kitchenSinkEntry<typeof route>({
  id: "umfrage",
  title: "Umfrage: Verfügbarkeiten angeben",
  path: "/umfrage/:token",
  figma: figma("2305-199551"),
  Component: Survey,
  states: {
    "persoenlich-leer": {
      title: "Persönlicher Link, leer",
      status: { kind: "differs", reason: base },
      loaderData: personal,
    },
    "persoenlich-ausgefuellt": {
      title: "Persönlicher Link, ausgefüllt",
      figma: figma("2632-87862"),
      status: { kind: "differs", reason: base },
      loaderData: { ...personal, values: filledValues() },
    },
    "persoenlich-keine-auswahl": {
      title: "Persönlicher Link, nichts ausgewählt",
      figma: figma("2635-170790"),
      status: { kind: "differs", reason: `${base}; ${personalHeading}` },
      loaderData: personal,
      actionData: { values: empty, errors: { slots: messages.noChoice } },
    },
    "persoenlich-widerspruch": {
      title: "Zeitfenster und „Kein Zeitfenster passt“ zugleich",
      figma: figma("2635-170792"),
      status: { kind: "differs", reason: `${base}; ${personalHeading}; ${contradictionText}` },
      loaderData: personal,
      actionData: {
        values: { ...filledValues(), none: true },
        errors: { slots: messages.contradiction },
      },
    },
    "persoenlich-nicht-mehr-verfuegbar": {
      title: "Zeitfenster nicht mehr verfügbar",
      status: { kind: "needs-design" },
      loaderData: personal,
      actionData: { values: filledValues(), errors: { slots: messages.unavailable } },
    },
    "link-leer": {
      title: "Allgemeiner Link, leer",
      figma: figma("2636-170804"),
      status: { kind: "differs", reason: `${base}; ${universalDiffers}` },
      loaderData: universal,
    },
    "link-ausgefuellt": {
      title: "Allgemeiner Link, ausgefüllt",
      figma: figma("2636-173247"),
      status: { kind: "differs", reason: `${base}; ${universalDiffers}` },
      loaderData: { ...universal, values: filledValues("Guest C") },
    },
    "link-keine-eingabe": {
      title: "Allgemeiner Link, nichts eingegeben",
      figma: figma("2635-168326"),
      status: {
        kind: "differs",
        reason: `${base}; ${universalDiffers}; Fehlertext „Geben Sie Ihren Namen an.“ statt „Geben Sie Ihren Vor- und Nachnamen an.“`,
      },
      loaderData: universal,
      actionData: { values: empty, errors: { name: messages.name, slots: messages.noChoice } },
    },
    "link-widerspruch": {
      title: "Allgemeiner Link, Zeitfenster und „Kein Zeitfenster passt“ zugleich",
      figma: figma("2635-169134"),
      status: { kind: "differs", reason: `${base}; ${universalDiffers}; ${contradictionText}` },
      loaderData: universal,
      actionData: {
        values: { ...filledValues("Guest C"), none: true },
        errors: { slots: messages.contradiction },
      },
    },
    "link-name-zu-lang": {
      title: "Allgemeiner Link, Name zu lang",
      status: { kind: "needs-design" },
      loaderData: universal,
      actionData: {
        values: filledValues("Guest C ".repeat(26)),
        errors: { name: messages.nameLength },
      },
    },
    "kein-zeitfenster-mehr": {
      title: "Kein Zeitfenster mehr übrig",
      figma: figma("2330-76560"),
      status: { kind: "differs", reason: noOptionDiffers },
      loaderData: { ...personal, days: [], proposedWindows: windowRows(offers) },
    },
  },
});

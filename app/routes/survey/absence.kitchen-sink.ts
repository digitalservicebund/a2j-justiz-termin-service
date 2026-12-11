import { absenceMessages, emptyDayInput } from "~/core/domain/absence";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./absence";
import SurveyAbsence from "./absence";

const empty = { start: emptyDayInput, end: emptyDayInput };

const day = {
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  kind: "tag" as const,
  editing: false,
  values: empty,
  cancelPath: "#",
};

const range = { ...day, kind: "zeitraum" as const };

const noTimes =
  "Ohne die optionalen Felder „Uhrzeit“: Abwesenheiten sind ganze Tage; Datum in einem Feld statt Tag, Monat und Jahr getrennt";

export const surveyAbsenceEntry = kitchenSinkEntry<typeof route>({
  id: "anfrage-abwesenheit",
  title: "Anfrage: Abwesenheit hinzufügen",
  path: "/anfrage/:token/abwesenheiten/:absenceId",
  figma: figma("2680-115691"),
  Component: SurveyAbsence,
  states: {
    tag: {
      title: "Tag hinzufügen",
      figma: figma("2680-115691"),
      status: { kind: "differs", reason: `${noTimes}; ${deadlineDiffers}` },
      loaderData: day,
    },
    zeitraum: {
      title: "Zeitraum hinzufügen",
      figma: figma("2774-164842"),
      status: { kind: "differs", reason: `${noTimes}; ${deadlineDiffers}` },
      loaderData: range,
    },
    "tag-aendern": {
      title: "Tag ändern",
      status: { kind: "needs-design" },
      loaderData: {
        ...day,
        editing: true,
        values: { start: { day: "19", month: "02", year: "2100" }, end: emptyDayInput },
      },
    },
    "zeitraum-aendern": {
      title: "Zeitraum ändern",
      status: { kind: "needs-design" },
      loaderData: {
        ...range,
        editing: true,
        values: {
          start: { day: "22", month: "12", year: "2099" },
          end: { day: "10", month: "01", year: "2100" },
        },
      },
    },
    "ungueltiges-datum": {
      title: "Ungültiges Datum",
      status: { kind: "needs-design" },
      loaderData: day,
      actionData: {
        values: { start: { day: "31", month: "02", year: "2100" }, end: emptyDayInput },
        errors: { start: absenceMessages.date },
      },
    },
    vergangenheit: {
      title: "Datum in der Vergangenheit",
      status: { kind: "needs-design" },
      loaderData: day,
      actionData: {
        values: { start: { day: "01", month: "01", year: "2001" }, end: emptyDayInput },
        errors: { start: absenceMessages.pastDate },
      },
    },
    "ende-vor-beginn": {
      title: "Enddatum vor Startdatum",
      status: { kind: "needs-design" },
      loaderData: range,
      actionData: {
        values: {
          start: { day: "10", month: "01", year: "2100" },
          end: { day: "22", month: "12", year: "2099" },
        },
        errors: { end: absenceMessages.endBeforeStart },
      },
    },
    "zeitraum-leer": {
      title: "Zeitraum ohne Daten",
      status: { kind: "needs-design" },
      loaderData: range,
      actionData: {
        values: empty,
        errors: { start: absenceMessages.startDate, end: absenceMessages.endDate },
      },
    },
    "zu-viele": {
      title: "Zu viele Abwesenheiten",
      status: { kind: "needs-design" },
      loaderData: day,
      actionData: {
        values: { start: { day: "19", month: "02", year: "2100" }, end: emptyDayInput },
        errors: { form: absenceMessages.tooMany },
      },
    },
  },
});

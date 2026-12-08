import { formatRangeLong } from "~/core/domain/time/format";
import { messages } from "~/routes/draft/schema";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import { offeredWindows } from "./survey.kitchen-sink";
import type * as route from "./window";
import SurveyWindow from "./window";

// The guest narrows down the window of 14 January 2099, 10:00 to 14:00.
const offer = offeredWindows[0]!;
const whole = { startHour: "10", startMinute: "00", endHour: "14", endMinute: "00" };

const page = {
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
  offer: formatRangeLong(offer),
  fields: whole,
  cancelHref: "#",
  editing: false,
};

export const surveyWindowEntry = kitchenSinkEntry<typeof route>({
  id: "anfrage-zeitfenster",
  title: "Anfrage: Kleineres Zeitfenster",
  path: "/anfrage/:token/zeitfenster",
  figma: figma("2491-260367"),
  Component: SurveyWindow,
  states: {
    neu: {
      title: "Neues Zeitfenster",
      status: {
        kind: "differs",
        reason: `Uhrzeit je in einem Feld statt Stunde und Minute getrennt; zusätzlich Legende „Kleineres Zeitfenster“ und Labels „Beginn“, „Ende“; Überzeile „Verfügbarkeit“ statt „Verfügbarkeiten“; ${deadlineDiffers}; Breadcrumb „Terminanfrage“ statt „Terminanfrage“`,
      },
      loaderData: page,
    },
    aendern: {
      title: "Zeitfenster ändern",
      status: { kind: "needs-design" },
      loaderData: {
        ...page,
        fields: { startHour: "11", startMinute: "00", endHour: "12", endMinute: "30" },
        editing: true,
      },
    },
    "ungueltige-uhrzeit": {
      title: "Ungültige Uhrzeiten",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        fields: { startHour: "25", startMinute: "00", endHour: "", endMinute: "" },
        errors: { start: messages.start, end: messages.end },
      },
    },
    "ende-vor-beginn": {
      title: "Ende vor Beginn",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        fields: { startHour: "13", startMinute: "00", endHour: "11", endMinute: "00" },
        errors: { range: messages.range },
      },
    },
    ausserhalb: {
      title: "Außerhalb des angebotenen Zeitfensters",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        fields: { startHour: "09", startMinute: "00", endHour: "11", endMinute: "00" },
        errors: { range: "Das kleinere Zeitfenster muss zwischen 10:00 und 14:00 liegen." },
      },
    },
    "zu-kurz": {
      title: "Zu kurz",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        fields: { startHour: "10", startMinute: "00", endHour: "10", endMinute: "30" },
        errors: { range: messages.tooShort(60) },
      },
    },
  },
});

import type { BreadcrumbItem } from "~/components/shared/Breadcrumb";
import { readTimeField, type TimeFieldNames } from "~/components/shared/date-time-field";
import { OVERVIEW_PATH } from "~/lib/web/paths";

import { defaultQuery, reviewSearch, type ReviewQuery } from "./review.schema";

// The page after the choice, once the Termin is confirmed.
export const selectBreadcrumbs = [
  { label: "Übersicht", href: OVERVIEW_PATH },
  { label: "Auswahl des Termins" },
] satisfies BreadcrumbItem[];

export const messages = {
  slot: "Wählen Sie ein Zeitfenster aus.",
  start: "Geben Sie eine gültige Startzeit an.",
  hint: (from: string, to: string) => `Startzeit zwischen ${from} und ${to}`,
  notExactlyOnce:
    "Diese Uhrzeit gibt es wegen der Zeitumstellung nicht oder zweimal. Wählen Sie eine andere.",
  outside: (from: string, to: string) => `Die Startzeit muss zwischen ${from} und ${to} liegen.`,
  tooShort: (latest: string, minDuration: string) =>
    `Die Startzeit darf nicht nach ${latest} liegen, damit mindestens ${minDuration} bleiben.`,
};

// `slot` is the key of the remaining window the judge picked. It carries the times, so a window
// that an answer changed in the meantime is not found any more instead of standing for another.
export type SelectValues = { slot: string; hour: string; minute: string };

export type SelectErrors = { slot?: string; start?: string };

export const emptyValues: SelectValues = { slot: "", hour: "", minute: "" };

// The start time, as separate parts or a native input. The search of the review page always
// carries the parts.
export const startTimeNames = {
  name: "start",
  hour: "stunde",
  minute: "minute",
} as const satisfies TimeFieldNames;

export function readValues(source: URLSearchParams | FormData): SelectValues {
  const slot = source.get("fenster");
  return {
    slot: typeof slot === "string" ? slot : "",
    ...readTimeField(source, startTimeNames),
  };
}

// The choice and the filters it was made under, for the next page of the choice.
export function selectionSearch(
  { slot, hour, minute }: SelectValues,
  query: ReviewQuery = defaultQuery,
): string {
  const search = new URLSearchParams({ fenster: slot, stunde: hour, minute });
  for (const [key, value] of new URLSearchParams(reviewSearch(query))) search.append(key, value);
  return search.toString();
}

// The window to start in and the filters it was found under, for the Startzeit page.
export function windowSearch(slot: string, query: ReviewQuery): string {
  const search = new URLSearchParams({ fenster: slot });
  for (const [key, value] of new URLSearchParams(reviewSearch(query))) search.append(key, value);
  return search.toString();
}

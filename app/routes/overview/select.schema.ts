import type { BreadcrumbItem } from "~/components/shared/Breadcrumb";
import { readTimeField, type TimeFieldNames } from "~/components/shared/date-time-field";
import { windowKey, type SlotWindow } from "~/core/domain/availability";
import { OVERVIEW_PATH } from "~/lib/web/paths";

export const selectBreadcrumbs = [
  { label: "Übersicht", href: OVERVIEW_PATH },
  { label: "Auswahl des Termins" },
] satisfies BreadcrumbItem[];

export const messages = {
  slot: "Wählen Sie ein Zeitfenster aus.",
  start: "Geben Sie eine gültige Startzeit an.",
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

export function selectionSearch({ slot, hour, minute }: SelectValues): string {
  return new URLSearchParams({ fenster: slot, stunde: hour, minute }).toString();
}

// The page of a Zeitfenster opens the choice with it picked: the first window the answers left of
// it. An earlier choice wins, and a Zeitfenster with nothing left picks nothing.
export function preselectSlot(
  values: SelectValues,
  remaining: SlotWindow[],
  slotId: string | null,
): SelectValues {
  if (values.slot || !slotId) return values;
  const window = remaining.find((candidate) => candidate.slotId === slotId);
  return window ? { ...values, slot: windowKey(window) } : values;
}

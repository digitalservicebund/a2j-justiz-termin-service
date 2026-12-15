import { readTimeField, type TimeFieldNames } from "~/components/shared/date-time-field";
import {
  findSameWeekday,
  isWeekday,
  type HearingHours,
  type SitzungstagEntry,
  type Weekday,
} from "~/core/domain/sitzungstag";
import { formatIsoWeekday, formatTimeOfDay } from "~/core/domain/time/format";
import { parseTimeOfDay } from "~/core/domain/time/time-of-day";

export const messages = {
  weekday: "Wählen Sie einen Sitzungstag aus.",
  start: "Geben Sie eine gültige Startzeit an.",
  end: "Geben Sie eine gültige Endzeit an.",
  range: "Die Endzeit muss nach der Startzeit liegen.",
  sameWeekday: (weekday: string) =>
    `${weekday} ist schon ein Sitzungstag. Ändern Sie seine Verhandlungszeiten in der Tabelle.`,
};

// The hearing hours as typed: both empty, or both filled in.
export type HoursInput = {
  startHour: string;
  startMinute: string;
  endHour: string;
  endMinute: string;
};

// The part of the hours an error belongs to. "range" covers the start/end pair.
export type HoursErrorGroup = "start" | "end" | "range";
export type HoursErrors = Partial<Record<HoursErrorGroup, string>>;

export const emptyHours: HoursInput = {
  startHour: "",
  startMinute: "",
  endHour: "",
  endMinute: "",
};

// The names of the time fields, as separate parts or native inputs.
export const hoursFieldNames = {
  start: { name: "start", hour: "startHour", minute: "startMinute" },
  end: { name: "end", hour: "endHour", minute: "endMinute" },
} as const satisfies Record<"start" | "end", TimeFieldNames>;

export function parseHoursForm(form: FormData): HoursInput {
  const start = readTimeField(form, hoursFieldNames.start);
  const end = readTimeField(form, hoursFieldNames.end);
  return {
    startHour: start.hour.trim(),
    startMinute: start.minute.trim(),
    endHour: end.hour.trim(),
    endMinute: end.minute.trim(),
  };
}

const twoDigits = (value: number) => String(value).padStart(2, "0");

// Saved hours as the form shows them. None leaves the fields empty.
export const toHoursInput = (hours: HearingHours | null): HoursInput =>
  hours
    ? {
        startHour: twoDigits(hours.start.hour),
        startMinute: twoDigits(hours.start.minute),
        endHour: twoDigits(hours.end.hour),
        endMinute: twoDigits(hours.end.minute),
      }
    : emptyHours;

// "08:30 bis 16:00"
export const describeHours = ({ start, end }: HearingHours) =>
  `${formatTimeOfDay(start)} bis ${formatTimeOfDay(end)}`;

const isEmpty = (input: HoursInput) => Object.values(input).every((value) => value === "");

// Optional hearing hours: all fields empty means none. Otherwise both times must be real clock
// times and the end must come after the start.
export function validateHours(
  input: HoursInput,
): { success: true; hours: HearingHours | null } | { success: false; errors: HoursErrors } {
  if (isEmpty(input)) return { success: true, hours: null };
  const errors: HoursErrors = {};
  const start = parseTimeOfDay(input.startHour, input.startMinute);
  const end = parseTimeOfDay(input.endHour, input.endMinute);
  if (start === null) errors.start = messages.start;
  if (end === null) errors.end = messages.end;
  if (start !== null && end !== null && Temporal.PlainTime.compare(end, start) <= 0) {
    errors.range = messages.range;
  }
  if (start === null || end === null || errors.range) return { success: false, errors };
  return { success: true, hours: { start, end } };
}

// What the form of a Sitzungstag holds, as typed.
export type SitzungstagInput = HoursInput & { weekday: string };

// The part of the form an error belongs to: the weekday, the hours, or "sameWeekday" for a weekday
// that already has a Sitzungstag.
export type SitzungstagErrorGroup = "weekday" | HoursErrorGroup | "sameWeekday";
export type SitzungstagErrors = Partial<Record<SitzungstagErrorGroup, string>>;

export const emptySitzungstag: SitzungstagInput = { weekday: "", ...emptyHours };

export function parseSitzungstagForm(form: FormData): SitzungstagInput {
  const weekday = form.get("weekday");
  return { weekday: typeof weekday === "string" ? weekday.trim() : "", ...parseHoursForm(form) };
}

// A saved Sitzungstag as the form shows it.
export const toSitzungstagInput = ({ weekday, hours }: SitzungstagEntry): SitzungstagInput => ({
  weekday: String(weekday),
  ...toHoursInput(hours),
});

// "Dienstag" or "Dienstag, 09:00 bis 12:00"
export const describeSitzungstag = ({ weekday, hours }: SitzungstagEntry) =>
  hours ? `${formatIsoWeekday(weekday)}, ${describeHours(hours)}` : formatIsoWeekday(weekday);

function parseWeekday(value: string): Weekday | null {
  if (!/^\d$/.test(value)) return null;
  const weekday = Number(value);
  return isWeekday(weekday) ? weekday : null;
}

// Checks the Sitzungstag that is being added or changed, also against the judge's other ones: a
// weekday can only be a Sitzungstag once.
export function validateSitzungstag(
  input: SitzungstagInput,
  others: readonly SitzungstagEntry[],
): { success: true; entry: SitzungstagEntry } | { success: false; errors: SitzungstagErrors } {
  const { weekday: weekdayInput, ...hoursInput } = input;
  const weekday = parseWeekday(weekdayInput);
  const hours = validateHours(hoursInput);
  const errors: SitzungstagErrors = hours.success ? {} : { ...hours.errors };
  if (weekday === null) errors.weekday = messages.weekday;
  if (weekday === null || !hours.success) return { success: false, errors };

  const entry = { weekday, hours: hours.hours };
  if (findSameWeekday(entry, others)) {
    return {
      success: false,
      errors: { sameWeekday: messages.sameWeekday(formatIsoWeekday(weekday)) },
    };
  }
  return { success: true, entry };
}

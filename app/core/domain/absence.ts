import {
  compareSitzungstage,
  hearingHoursOn,
  type HearingHours,
  type HearingSchedule,
  type Weekday,
} from "./sitzungstag.ts";
import { calendarDateFrom } from "./time/calendar-date.ts";
import { berlinDay } from "./time/time-zone.ts";

// An Abwesenheit: Berlin calendar days on which a guest of a Terminanfrage cannot come to court.
// Guests share them, if they want, after they answered, so the court can find a Termin outside
// them. An Abwesenheit is one day, or a range of days from start to end, both included. It has no
// times and does not repeat.

// A single day has the same start and end.
export type AbsenceDays = { start: Temporal.PlainDate; end: Temporal.PlainDate };
export type Absence = AbsenceDays & { id: string };

// "tag": one day. "zeitraum": a range of days.
const ABSENCE_KINDS = ["tag", "zeitraum"] as const;
export type AbsenceKind = (typeof ABSENCE_KINDS)[number];

export const isAbsenceKind = (value: string | null): value is AbsenceKind =>
  (ABSENCE_KINDS as ReadonlyArray<string | null>).includes(value);

// The form of a stored Abwesenheit: a single day is changed as one.
export const kindOf = ({ start, end }: AbsenceDays): AbsenceKind =>
  start.equals(end) ? "tag" : "zeitraum";

// A guest shares a few holidays, not a calendar. This keeps a form from filling the database.
export const MAX_ABSENCES = 30;

export const absenceMessages = {
  date: "Geben Sie ein gültiges Datum an.",
  startDate: "Geben Sie ein gültiges Startdatum an.",
  endDate: "Geben Sie ein gültiges Enddatum an.",
  pastDate: "Das Datum darf nicht in der Vergangenheit liegen.",
  pastStart: "Das Startdatum darf nicht in der Vergangenheit liegen.",
  endBeforeStart: "Das Enddatum darf nicht vor dem Startdatum liegen.",
  tooMany: `Sie können höchstens ${MAX_ABSENCES} Abwesenheiten hinzufügen.`,
} as const;

// The parts of a date as typed into the form.
export type DayInput = { day: string; month: string; year: string };

const toNumber = (value: string, pattern: RegExp) =>
  pattern.test(value.trim()) ? Number(value.trim()) : null;

// The day, if the input names one that exists.
export function parseDay(input: DayInput): Temporal.PlainDate | null {
  return calendarDateFrom({
    year: toNumber(input.year, /^\d{4}$/),
    month: toNumber(input.month, /^\d{1,2}$/),
    day: toNumber(input.day, /^\d{1,2}$/),
  });
}

// A stored day as the form shows it.
export function toDayInput(day: Temporal.PlainDate): DayInput {
  const [year = "", month = "", date = ""] = day.toString().split("-");
  return { day: date, month, year };
}

export const emptyDayInput: DayInput = { day: "", month: "", year: "" };

// What the form sends. A single day only has a start.
export type AbsenceInput = { start: DayInput; end: DayInput };

export type AbsenceErrors = { start?: string; end?: string; form?: string };

export type AbsenceResult =
  | { success: true; days: AbsenceDays }
  | { success: false; errors: AbsenceErrors };

type ValidateOptions = {
  kind: AbsenceKind;
  now: Temporal.Instant;
  // How many Abwesenheiten the guest has besides the one being saved.
  others: number;
};

// Checks an Abwesenheit as typed: real dates, not in the past, the end not before the start, and
// not more than MAX_ABSENCES in all. A range may end on its start day; then it is a single day.
export function validateAbsence(
  input: AbsenceInput,
  { kind, now, others }: ValidateOptions,
): AbsenceResult {
  const today = berlinDay(now);
  const range = kind === "zeitraum";
  const errors: AbsenceErrors = {};

  const start = parseDay(input.start);
  if (start === null) errors.start = range ? absenceMessages.startDate : absenceMessages.date;
  else if (Temporal.PlainDate.compare(start, today) < 0)
    errors.start = range ? absenceMessages.pastStart : absenceMessages.pastDate;

  const end = range ? parseDay(input.end) : start;
  if (range) {
    if (end === null) errors.end = absenceMessages.endDate;
    else if (start !== null && Temporal.PlainDate.compare(end, start) < 0)
      errors.end = absenceMessages.endBeforeStart;
  }

  if (others >= MAX_ABSENCES) errors.form = absenceMessages.tooMany;

  if (Object.keys(errors).length > 0 || start === null || end === null) {
    return { success: false, errors };
  }
  return { success: true, days: { start, end } };
}

// By start, then by end.
export const compareAbsences = (a: AbsenceDays, b: AbsenceDays) =>
  Temporal.PlainDate.compare(a.start, b.start) || Temporal.PlainDate.compare(a.end, b.end);

// The judge's Sitzungstage with the hours that count on them, as hearingHoursOn() says: their own,
// else the general Verhandlungszeiten, else none. Guests see them while they add Abwesenheiten.
export type SitzungstagHours = { weekday: Weekday; hours: HearingHours | null };

// 1 January 2024 was a Monday, so the Nth of January 2024 has ISO weekday N.
const dayOfWeekday = (weekday: Weekday) =>
  Temporal.PlainDate.from({ year: 2024, month: 1, day: weekday });

export function sitzungstageWithHours(schedule: HearingSchedule): SitzungstagHours[] {
  return [...schedule.sitzungstage]
    .sort(compareSitzungstage)
    .map(({ weekday }) => ({ weekday, hours: hearingHoursOn(dayOfWeekday(weekday), schedule) }));
}

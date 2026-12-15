import { z } from "zod";

import {
  readDateField,
  readTimeField,
  type DateFieldNames,
  type TimeFieldNames,
} from "~/components/shared/date-time-field";
import { calendarDateFrom } from "~/core/domain/time/calendar-date";
import { formatCalendarDate, formatTimeOfDay } from "~/core/domain/time/format";
import { minutesBetween, parseTimeOfDay } from "~/core/domain/time/time-of-day";
import { berlinDay } from "~/core/domain/time/time-zone";
import { checkWallClock, type WallClockKind } from "~/core/domain/time/wall-clock";
import { courtMessages } from "~/lib/web/court-form";

export const MIN_SLOTS = 2;
export const MAX_SLOTS = 20;
const MAX_AKTENZEICHEN_LENGTH = 50;
// A time slot lies within one day, so it is at most 23 hours and 59 minutes long.
export const MAX_MIN_DURATION = 23 * 60 + 59;

export const formatMinutes = (minutes: number) =>
  minutes === 1 ? "1 Minute" : `${minutes} Minuten`;

export const messages = {
  aktenzeichenRequired: "Geben Sie ein Aktenzeichen an.",
  aktenzeichenTooLong: `Das Aktenzeichen darf höchstens ${MAX_AKTENZEICHEN_LENGTH} Zeichen lang sein.`,
  // A draft takes the court of its judge, so it only lacks one when the judge has none.
  courtRequired: courtMessages.none,
  minDurationRequired: "Geben Sie eine Mindestdauer an.",
  minDurationInvalid: "Geben Sie die Mindestdauer in ganzen Minuten an, zum Beispiel 30.",
  minDurationTooLong: `Die Mindestdauer darf höchstens ${MAX_MIN_DURATION} Minuten betragen.`,
  date: "Geben Sie ein gültiges Datum an.",
  pastDate: "Das Datum darf nicht in der Vergangenheit liegen.",
  start: "Geben Sie eine gültige Startzeit an.",
  end: "Geben Sie eine gültige Endzeit an.",
  range: "Die Endzeit muss nach der Startzeit liegen.",
  tooShort: (minDurationMinutes: number) =>
    `Das Zeitfenster muss mindestens ${formatMinutes(minDurationMinutes)} lang sein.`,
  skippedTime: "Diese Uhrzeit gibt es wegen der Zeitumstellung nicht. Wählen Sie eine andere.",
  repeatedTime: "Diese Uhrzeit kommt wegen der Zeitumstellung zweimal vor. Wählen Sie eine andere.",
  overlap: (otherRow: number) =>
    `Dieses Zeitfenster überschneidet sich mit Zeitfenster ${otherRow}.`,
  // On the page of a single time slot there is no row number to point to.
  overlapWith: (when: string) =>
    `Dieses Zeitfenster überschneidet sich mit dem Zeitfenster ${when}.`,
  tooFewSlots: "Geben Sie mindestens zwei Zeitfenster an.",
  tooManySlots: `Geben Sie höchstens ${MAX_SLOTS} Zeitfenster an.`,
  responseDeadlineRequired: "Geben Sie ein Rückmeldedatum an.",
  responseDeadlinePast: "Das Rückmeldedatum darf nicht in der Vergangenheit liegen.",
};

const slotFields = [
  "day",
  "month",
  "year",
  "startHour",
  "startMinute",
  "endHour",
  "endMinute",
] as const;

type SlotField = (typeof slotFields)[number];
export type SlotInput = Record<SlotField, string>;

// Part of a row an error belongs to. "range" covers the start/end pair, including a slot that is
// shorter than the minimum duration, and "overlap" the whole row.
export type SlotErrorGroup = "date" | "start" | "end" | "range" | "overlap";

export const emptySlot: SlotInput = {
  day: "",
  month: "",
  year: "",
  startHour: "",
  startMinute: "",
  endHour: "",
  endMinute: "",
};

export function isEmptySlot(slot: SlotInput): boolean {
  return slotFields.every((field) => slot[field].trim() === "");
}

const SlotInputSchema = z.object({
  day: z.string().trim(),
  month: z.string().trim(),
  year: z.string().trim(),
  startHour: z.string().trim(),
  startMinute: z.string().trim(),
  endHour: z.string().trim(),
  endMinute: z.string().trim(),
});

function toNumber(value: string, pattern: RegExp): number | null {
  return pattern.test(value) ? Number(value) : null;
}

function parseDate(slot: Pick<SlotInput, "day" | "month" | "year">): Temporal.PlainDate | null {
  return calendarDateFrom({
    year: toNumber(slot.year, /^\d{4}$/),
    month: toNumber(slot.month, /^\d{1,2}$/),
    day: toNumber(slot.day, /^\d{1,2}$/),
  });
}

const timeMessage: Record<Exclude<WallClockKind, "ok">, string> = {
  skipped: messages.skippedTime,
  repeated: messages.repeatedTime,
};

// The switch between summer and winter time skips or repeats an hour at night, and a wall-clock
// time in it does not name one instant.
function timeProblem(date: Temporal.PlainDate, time: Temporal.PlainTime): string | null {
  const { year, month, day } = date;
  const { hour, minute } = time;
  const kind = checkWallClock({ year, month, day, hour, minute });
  return kind === "ok" ? null : timeMessage[kind];
}

type CompleteSlot = {
  index: number;
  date: Temporal.PlainDate;
  start: Temporal.PlainTime;
  end: Temporal.PlainTime;
};

type SlotIssue = { group: SlotErrorGroup; message: string };

// Everything that is wrong with one filled-in slot, and its parsed parts when nothing is. Without a
// minimum duration, any slot that ends after it starts is long enough.
function checkSlot(
  slot: SlotInput,
  now: Date,
  minDurationMinutes: number | null = null,
): { issues: SlotIssue[]; parsed?: Omit<CompleteSlot, "index"> } {
  const issues: SlotIssue[] = [];
  const add = (group: SlotErrorGroup, message: string) => issues.push({ group, message });

  const date = parseDate(slot);
  const start = parseTimeOfDay(slot.startHour, slot.startMinute);
  const end = parseTimeOfDay(slot.endHour, slot.endMinute);

  if (date === null) add("date", messages.date);
  else if (Temporal.PlainDate.compare(date, berlinDay(now)) < 0) add("date", messages.pastDate);
  if (start === null) add("start", messages.start);
  else if (date !== null) {
    const problem = timeProblem(date, start);
    if (problem) add("start", problem);
  }
  if (end === null) add("end", messages.end);
  else if (date !== null) {
    const problem = timeProblem(date, end);
    if (problem) add("end", problem);
  }
  if (start !== null && end !== null) {
    const minutes = minutesBetween(start, end);
    if (minutes <= 0) add("range", messages.range);
    else if (minDurationMinutes !== null && minutes < minDurationMinutes) {
      add("range", messages.tooShort(minDurationMinutes));
    }
  }

  if (issues.length === 0 && date !== null && start !== null && end !== null) {
    return { issues, parsed: { date, start, end } };
  }
  return { issues };
}

const overlaps = (a: Omit<CompleteSlot, "index">, b: Omit<CompleteSlot, "index">) =>
  a.date.equals(b.date) &&
  Temporal.PlainTime.compare(a.start, b.end) < 0 &&
  Temporal.PlainTime.compare(b.start, a.end) < 0;

function createTerminSchema(now: Date, minDurationRequired: boolean) {
  return z
    .object({
      aktenzeichen: z
        .string()
        .trim()
        .min(1, messages.aktenzeichenRequired)
        .max(MAX_AKTENZEICHEN_LENGTH, messages.aktenzeichenTooLong),
      minDurationMinutes: z.number().int().min(1).max(MAX_MIN_DURATION).nullable(),
      // Which codes may be picked is checked where the code is entered.
      courtCode: z.string().min(1, messages.courtRequired).nullable(),
      slots: z.array(SlotInputSchema),
      responseDeadline: z.instanceof(Temporal.PlainDate).nullable(),
    })
    .superRefine(({ minDurationMinutes, courtCode, slots, responseDeadline }, ctx) => {
      if (courtCode === null) {
        ctx.addIssue({ code: "custom", path: ["courtCode"], message: messages.courtRequired });
      }

      // Today is allowed: the guests can still answer until 23:59.
      const deadlineProblem =
        responseDeadline === null
          ? messages.responseDeadlineRequired
          : Temporal.PlainDate.compare(responseDeadline, berlinDay(now)) < 0
            ? messages.responseDeadlinePast
            : undefined;
      if (deadlineProblem) {
        ctx.addIssue({ code: "custom", path: ["responseDeadline"], message: deadlineProblem });
      }

      if (minDurationRequired && minDurationMinutes === null) {
        ctx.addIssue({
          code: "custom",
          path: ["minDurationMinutes"],
          message: messages.minDurationRequired,
        });
      }

      let rowErrors = 0;
      const complete: CompleteSlot[] = [];
      slots.forEach((slot, index) => {
        if (isEmptySlot(slot)) return;
        const { issues, parsed } = checkSlot(slot, now, minDurationMinutes);
        for (const { group, message } of issues) {
          rowErrors += 1;
          ctx.addIssue({ code: "custom", path: ["slots", index, group], message });
        }
        if (parsed) complete.push({ index, ...parsed });
      });

      // Windows that merely touch (one ends when the next starts) are fine.
      complete.forEach((slot, position) => {
        const earlier = complete.slice(0, position).find((other) => overlaps(other, slot));
        if (earlier) {
          rowErrors += 1;
          ctx.addIssue({
            code: "custom",
            path: ["slots", slot.index, "overlap"],
            message: messages.overlap(earlier.index + 1),
          });
        }
      });

      if (slots.length > MAX_SLOTS) {
        ctx.addIssue({ code: "custom", path: ["slots"], message: messages.tooManySlots });
      } else if (rowErrors === 0 && complete.length < MIN_SLOTS) {
        // Row errors come first; the count only matters once every filled row is valid.
        ctx.addIssue({ code: "custom", path: ["slots"], message: messages.tooFewSlots });
      }
    });
}

// Saving a draft only needs the Aktenzeichen to fit; "Weiter" also needs it to be filled in.
export function aktenzeichenProblem(value: string, { required }: { required: boolean }) {
  const trimmed = value.trim();
  if (trimmed.length > MAX_AKTENZEICHEN_LENGTH) return messages.aktenzeichenTooLong;
  if (required && trimmed.length === 0) return messages.aktenzeichenRequired;
  return undefined;
}

// The Tag, Monat and Jahr of the Rückmeldedatum as typed.
export type DateInput = { day: string; month: string; year: string };

export const emptyDate: DateInput = { day: "", month: "", year: "" };

// The names of the date field of the Rückmeldedatum, as separate parts or a native input.
export const responseDeadlineFieldNames = {
  name: "responseDeadline",
  day: "responseDeadlineDay",
  month: "responseDeadlineMonth",
  year: "responseDeadlineYear",
} as const satisfies DateFieldNames;

// Reads the Rückmeldedatum as typed into the form: a day, or null when the field is empty. Whether
// it is required and not in the past is checked with the rest of the draft.
export function parseResponseDeadline(
  input: DateInput,
): { day: Temporal.PlainDate | null; problem?: undefined } | { problem: string } {
  const trimmed = {
    day: input.day.trim(),
    month: input.month.trim(),
    year: input.year.trim(),
  };
  if (trimmed.day === "" && trimmed.month === "" && trimmed.year === "") return { day: null };
  const day = parseDate(trimmed);
  return day === null ? { problem: messages.date } : { day };
}

// A stored Rückmeldedatum as the form shows it.
export function toDateInput(day: Temporal.PlainDate): DateInput {
  const [year = "", month = "", date = ""] = day.toString().split("-");
  return { day: date, month, year };
}

// Reads the minimum duration as typed into the form. Saving a draft accepts an empty field;
// "Weiter" needs it to be filled in.
export function parseMinDuration(
  value: string,
  { required }: { required: boolean },
): { minutes: number | null; problem?: undefined } | { problem: string } {
  const trimmed = value.trim();
  if (trimmed === "") {
    return required ? { problem: messages.minDurationRequired } : { minutes: null };
  }
  if (!/^\d+$/.test(trimmed) || Number(trimmed) < 1) {
    return { problem: messages.minDurationInvalid };
  }
  const minutes = Number(trimmed);
  if (minutes > MAX_MIN_DURATION) return { problem: messages.minDurationTooLong };
  return { minutes };
}

export type CreateTerminValues = {
  aktenzeichen: string;
  minDurationMinutes: number | null;
  // The code of the court in GDS.Gerichte.
  courtCode: string | null;
  slots: SlotInput[];
  // The Rückmeldedatum, a Berlin day.
  responseDeadline: Temporal.PlainDate | null;
};

export type CreateTerminErrors = {
  aktenzeichen?: string;
  minDuration?: string;
  court?: string;
  responseDeadline?: string;
  slots?: string;
  // Keyed by row index, then by the part of the row the message belongs to.
  rows: Record<number, Partial<Record<SlotErrorGroup, string>>>;
};

// The names of the date and time fields of a slot, as separate parts or native inputs.
export const slotFieldNames = {
  date: { name: "date", day: "day", month: "month", year: "year" },
  start: { name: "start", hour: "startHour", minute: "startMinute" },
  end: { name: "end", hour: "endHour", minute: "endMinute" },
} as const satisfies {
  date: DateFieldNames;
  start: TimeFieldNames;
  end: TimeFieldNames;
};

export function parseSlotForm(form: FormData): SlotInput {
  const start = readTimeField(form, slotFieldNames.start);
  const end = readTimeField(form, slotFieldNames.end);
  return {
    ...readDateField(form, slotFieldNames.date),
    startHour: start.hour,
    startMinute: start.minute,
    endHour: end.hour,
    endMinute: end.minute,
  };
}

// Without the pilot feature "min-duration" the judge is not asked for a minimum duration, so it is
// not required. One that is stored still applies to the slots.
export function validateCreateTermin(
  values: CreateTerminValues,
  {
    now = new Date(),
    minDurationRequired = true,
  }: { now?: Date; minDurationRequired?: boolean } = {},
): { success: true } | { success: false; errors: CreateTerminErrors } {
  const result = createTerminSchema(now, minDurationRequired).safeParse(values);
  if (result.success) return { success: true };

  const errors: CreateTerminErrors = { rows: {} };
  for (const issue of result.error.issues) {
    const [first, index, group] = issue.path;
    if (first === "aktenzeichen") errors.aktenzeichen ??= issue.message;
    else if (first === "minDurationMinutes") errors.minDuration ??= issue.message;
    else if (first === "courtCode") errors.court ??= issue.message;
    else if (first === "responseDeadline") errors.responseDeadline ??= issue.message;
    else if (first === "slots" && index === undefined) errors.slots ??= issue.message;
    else if (first === "slots" && typeof index === "number") {
      (errors.rows[index] ??= {})[group as SlotErrorGroup] ??= issue.message;
    }
  }
  return { success: false, errors };
}

export type SlotErrors = Partial<Record<SlotErrorGroup, string>>;

// The day and the times of a slot as typed, or null unless all three are readable. Says nothing
// else about whether the slot is valid; validateSlot() does.
export function readSlot(
  slot: SlotInput,
): { day: Temporal.PlainDate; start: Temporal.PlainTime; end: Temporal.PlainTime } | null {
  const day = parseDate(slot);
  const start = parseTimeOfDay(slot.startHour, slot.startMinute);
  const end = parseTimeOfDay(slot.endHour, slot.endMinute);
  return day === null || start === null || end === null ? null : { day, start, end };
}

// "am 17. September 2026, 10:00 bis 14:00"
function describeComplete({ date, start, end }: Omit<CompleteSlot, "index">): string {
  return `am ${formatCalendarDate(date)}, ${formatTimeOfDay(start)} bis ${formatTimeOfDay(end)}`;
}

// Checks the one slot that is being added or changed, against the other slots of the draft and
// against the minimum duration, when the draft has one.
export function validateSlot(
  slot: SlotInput,
  others: SlotInput[],
  now: Date = new Date(),
  minDurationMinutes: number | null = null,
): { success: true } | { success: false; errors: SlotErrors } {
  const { issues, parsed } = checkSlot(slot, now, minDurationMinutes);
  const errors: SlotErrors = {};
  for (const { group, message } of issues) errors[group] ??= message;

  if (parsed) {
    for (const other of others) {
      const { parsed: otherParsed } = checkSlot(other, new Date(0));
      if (otherParsed && overlaps(otherParsed, parsed)) {
        errors.overlap = messages.overlapWith(describeComplete(otherParsed));
        break;
      }
    }
  }
  return Object.keys(errors).length === 0 ? { success: true } : { success: false, errors };
}

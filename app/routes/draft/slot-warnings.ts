import {
  compareSitzungstage,
  isSitzungstag,
  type SitzungstagEntry,
} from "~/core/domain/sitzungstag";
import {
  formatCalendarDay,
  formatIsoWeekday,
  formatWeekdayOfCalendarDay,
} from "~/core/domain/time/format";
import { toHoursAndMinutes } from "~/core/domain/time/time-of-day";

// A public holiday on the day of a time slot. Nationwide when it holds in every Bundesland, so the
// court does not matter; uncertain when it only holds in some places and the sources do not say
// whether the court sits in one of them.
export type SlotHoliday = { name: string; certain: boolean; nationwide: boolean };

export type SlotWarningContext = {
  holiday: SlotHoliday | undefined;
  sitzungstage: readonly SitzungstagEntry[];
  // The slot starts before the Rückmeldedatum of the draft ends.
  beforeDeadline?: boolean;
};

// "Montag", "Dienstag und Donnerstag", "Montag, Mittwoch und Freitag"
function joinGerman(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} und ${words.at(-1)}`;
}

function holidayWarning(date: string, { name, certain, nationwide }: SlotHoliday): string {
  if (!certain) return `Am ${date} ist möglicherweise Feiertag am Gericht (${name}).`;
  return nationwide
    ? `Am ${date} ist bundesweiter Feiertag (${name}).`
    : `Am ${date} ist Feiertag am Gericht (${name}).`;
}

function sitzungstagWarning(
  day: Temporal.PlainDate,
  date: string,
  sitzungstage: readonly SitzungstagEntry[],
) {
  const weekdays = sitzungstage.toSorted(compareSitzungstage).map((entry) => entry.weekday);
  const names = joinGerman(weekdays.map(formatIsoWeekday));
  const yours =
    weekdays.length === 1
      ? `Ihr Sitzungstag ist der ${names}.`
      : `Ihre Sitzungstage sind ${names}.`;
  return `Der ${date} ist ein ${formatWeekdayOfCalendarDay(day)}. ${yours}`;
}

// Why the judge may not want to offer a time slot on a Berlin day: a public holiday at the court, a
// day that is not one of the judge's Sitzungstage, or a slot before the Rückmeldedatum ends. These are warnings, not errors: the judge may
// still offer the day. A judge without Sitzungstage is not warned about them.
export function slotWarnings(
  day: Temporal.PlainDate,
  { holiday, sitzungstage, beforeDeadline = false }: SlotWarningContext,
): string[] {
  const date = formatCalendarDay(day);
  const warnings: string[] = [];
  if (holiday) warnings.push(holidayWarning(date, holiday));
  if (sitzungstage.length > 0 && !isSitzungstag(day, sitzungstage)) {
    warnings.push(sitzungstagWarning(day, date, sitzungstage));
  }
  if (beforeDeadline) {
    warnings.push(
      `Der ${date} liegt vor dem Ende des Rückmeldedatums. Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet.`,
    );
  }
  return warnings;
}

// Names exactly the time slot the judge was warned about, so a second "Speichern" with the same
// values saves it and any change warns again.
export const slotFingerprint = ({
  day,
  start,
  end,
}: {
  day: Temporal.PlainDate;
  start: Temporal.PlainTime;
  end: Temporal.PlainTime;
}) => `${day.toString()}T${toHoursAndMinutes(start)}/${toHoursAndMinutes(end)}`;

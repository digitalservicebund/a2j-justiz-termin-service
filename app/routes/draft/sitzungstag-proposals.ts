import type { Holiday } from "~/core/domain/court/holidays.server";
import {
  hearingHoursOn,
  isSitzungstag,
  type HearingHours,
  type HearingSchedule,
} from "~/core/domain/sitzungstag";
import { formatSlotDate, formatMonth, formatMonthSpan } from "~/core/domain/time/format";

// The first months are open. The later months of that year are in one accordion, and the whole year
// after it in another: in December 2026, December 2026 to May 2027 are open, then come "Juni bis
// Dezember 2027" and "Januar bis Dezember 2028".
const OPEN_MONTHS = 6;

const firstFolded = (today: Temporal.PlainDate) =>
  today.toPlainYearMonth().add({ months: OPEN_MONTHS });

// The last month the page proposes Sitzungstage in: December of the year after the folded months
// start.
export const lastProposedMonth = (today: Temporal.PlainDate) =>
  Temporal.PlainYearMonth.from({ year: firstFolded(today).year + 1, month: 12 });

// A day the judge can pick: a Sitzungstag with the hours its time slot gets.
export type ProposedDay = { day: Temporal.PlainDate; hours: HearingHours };

// The whole day, for a Sitzungstag without any hearing hours. It ends at 23:59, as the
// Rückmeldedatum does, so the time slot stays on its day.
export const WHOLE_DAY: HearingHours = {
  start: Temporal.PlainTime.from("00:00"),
  end: Temporal.PlainTime.from("23:59"),
};

// The Sitzungstage from today on, each with the hours it gets as a time slot: its own Abweichende
// Verhandlungszeiten, else the general Verhandlungszeiten, else the whole day.
export function proposeSitzungstage(
  schedule: HearingSchedule,
  today: Temporal.PlainDate,
): ProposedDay[] {
  const end = lastProposedMonth(today).add({ months: 1 }).toPlainDate({ day: 1 });
  const days: ProposedDay[] = [];
  for (let day = today; Temporal.PlainDate.compare(day, end) < 0; day = day.add({ days: 1 })) {
    if (!isSitzungstag(day, schedule.sitzungstage)) continue;
    days.push({ day, hours: hearingHoursOn(day, schedule) ?? WHOLE_DAY });
  }
  return days;
}

export type MonthGroup<Day> = { key: string; label: string; days: Day[] };

// An accordion of several months, "Juni bis Dezember 2027", each month with its own heading.
export type FoldedMonths<Day> = { key: string; label: string; months: Array<MonthGroup<Day>> };

export type ProposalGroups<Day> = {
  // The first months, always shown.
  open: Array<MonthGroup<Day>>;
  // The rest of the year the open months end in, then the whole next year.
  folded: Array<FoldedMonths<Day>>;
};

// Groups the days by month, counted from the month of today: a month without a Sitzungstag still
// has its place, so the months shown stay the same whatever the judge's weekdays are. Empty months
// and accordions are left out.
export function groupProposals<Day extends { day: Temporal.PlainDate }>(
  days: readonly Day[],
  today: Temporal.PlainDate,
): ProposalGroups<Day> {
  const group = (month: Temporal.PlainYearMonth): MonthGroup<Day> => ({
    key: month.toString(),
    label: formatMonth(month),
    days: days.filter(({ day }) => day.toPlainYearMonth().equals(month)),
  });
  // The months from first to last that have a day.
  const months = (first: Temporal.PlainYearMonth, last: Temporal.PlainYearMonth) => {
    const groups: Array<MonthGroup<Day>> = [];
    for (let month = first; Temporal.PlainYearMonth.compare(month, last) <= 0;) {
      groups.push(group(month));
      month = month.add({ months: 1 });
    }
    return groups.filter((entry) => entry.days.length > 0);
  };
  const folded = (
    key: string,
    first: Temporal.PlainYearMonth,
    last: Temporal.PlainYearMonth,
  ): Array<FoldedMonths<Day>> => {
    const inside = months(first, last);
    return inside.length > 0 ? [{ key, label: formatMonthSpan(first, last), months: inside }] : [];
  };

  const start = firstFolded(today);
  const yearEnd = Temporal.PlainYearMonth.from({ year: start.year, month: 12 });
  const nextYear = Temporal.PlainYearMonth.from({ year: start.year + 1, month: 1 });
  return {
    open: months(today.toPlainYearMonth(), start.subtract({ months: 1 })),
    folded: [
      ...folded("restliches-jahr", start, yearEnd),
      ...folded("naechstes-jahr", nextYear, lastProposedMonth(today)),
    ],
  };
}

export type DayOption = { key: string; label: string };

// "Donnerstag, 24. Dezember 2026 (Feiertag: Heiligabend; bereits hinzugefügt: 10:00 bis 12:00)".
// A day that already has time slots names them; the judge can still add another one.
export function dayOption(
  day: Temporal.PlainDate,
  { holiday, added }: { holiday: Holiday | undefined; added: readonly string[] },
): DayOption {
  const notes = [
    holiday && `${holiday.certain ? "Feiertag" : "möglicherweise Feiertag"}: ${holiday.name}`,
    added.length > 0 && `bereits hinzugefügt: ${added.join(", ")}`,
  ].filter(Boolean);
  const label = formatSlotDate(day);
  return {
    key: day.toString(),
    label: notes.length > 0 ? `${label} (${notes.join("; ")})` : label,
  };
}

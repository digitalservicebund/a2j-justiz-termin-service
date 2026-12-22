import { getResponseWorkingDays } from "~/adapters/users/richter.server";
import { holidayAt } from "~/core/domain/court/holidays.server";
import { formatWeekdayOfCalendarDay } from "~/core/domain/time/format";
import {
  isWeekend,
  nthWorkingDay,
  startsBeforeDeadlineEnds,
} from "~/core/domain/time/response-deadline";
import { berlinDay } from "~/core/domain/time/time-zone";
import { getDb } from "~/database/database";

import type { DeadlineDay } from "./deadline-note";

// Working days skip weekends and the public holidays at the court. Without a court only the
// nationwide holidays count. A holiday that only possibly holds at the court counts as one: a
// deadline a day later is better than one on a day the court may be closed.
const isHolidayAt = (courtCode: string | null | undefined) => (day: Temporal.PlainDate) =>
  holidayAt(courtCode, day) !== undefined;

// The Rückmeldedatum the draft page proposes: the `workingDays`th working day at the court from
// today in Berlin on. Today counts if it is a working day, whatever the time: 1 proposes today.
export function proposeResponseDeadline(
  courtCode: string | null | undefined,
  workingDays: number,
  now: Temporal.Instant,
): Temporal.PlainDate {
  return nthWorkingDay(berlinDay(now), workingDays, isHolidayAt(courtCode));
}

// Why the Rückmeldedatum is not a working day at the court, if it is not. Such a day is allowed;
// the page only points it out.
export function deadlineDayOf(
  courtCode: string | null | undefined,
  day: Temporal.PlainDate,
): DeadlineDay | null {
  const holiday = holidayAt(courtCode, day);
  if (holiday) return { holiday };
  if (isWeekend(day)) return { weekend: formatWeekdayOfCalendarDay(day) };
  return null;
}

// Whether the slot starts before the Rückmeldedatum ends, so it may come before every guest
// answered.
export const beforeDeadline = (start: Temporal.Instant, deadline: Temporal.PlainDate | null) =>
  deadline !== null && startsBeforeDeadlineEnds(start, deadline);

// The Rückmeldedatum of a draft: the one it has, else the one the draft page proposes.
export async function draftDeadlineDay(
  userId: string,
  courtCode: string | null | undefined,
  stored: Temporal.PlainDate | null | undefined,
): Promise<Temporal.PlainDate> {
  return (
    stored ??
    proposeResponseDeadline(
      courtCode,
      await getResponseWorkingDays(getDb(), userId),
      Temporal.Now.instant(),
    )
  );
}

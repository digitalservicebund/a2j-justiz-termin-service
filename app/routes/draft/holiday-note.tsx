import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import type { Holiday } from "~/core/domain/court/holidays.server";

import "./holiday-note.css";

// "Feiertag: Heilige Drei Könige" under the date of a time slot that falls on a public holiday at
// the court, or "Möglicherweise Feiertag: Fronleichnam" when the day only holds in some places and
// the sources do not say whether the court sits in one of them. It is a warning, not an error: the
// judge may still offer the day.
export function HolidayNote({ holiday }: Readonly<{ holiday: Holiday }>) {
  return (
    <span className="holiday-note">
      <KernIcon name="warning" size="small" />
      <span>
        {holiday.certain ? "Feiertag" : "Möglicherweise Feiertag"}: {holiday.name}
      </span>
    </span>
  );
}

const title = (count: number, certain: boolean) => {
  const where = certain ? "auf einem Feiertag" : "möglicherweise auf einem Feiertag";
  return count === 1 ? `Ein Zeitfenster liegt ${where}.` : `${count} Zeitfenster liegen ${where}.`;
};

// Above the time slots, when at least one of them falls on a public holiday at the court. It only
// says "möglicherweise" when none of them is certain.
export function HolidayAlert({ holidays }: Readonly<{ holidays: ReadonlyArray<Holiday | null> }>) {
  const found = holidays.filter((holiday) => holiday !== null);
  if (found.length === 0) return null;
  return (
    <KernAlert
      type="warning"
      title={title(
        found.length,
        found.some(({ certain }) => certain),
      )}
      message="Am Feiertag wird am Gericht in der Regel nicht verhandelt. Prüfen Sie, ob Sie das Zeitfenster anbieten möchten."
    />
  );
}

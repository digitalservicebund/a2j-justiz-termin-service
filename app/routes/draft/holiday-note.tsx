import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernIcon } from "~/components/shared/kern/KernIcon";

import "./holiday-note.css";

// "Feiertag: Heilige Drei Könige" under the date of a time slot that falls on a public holiday at
// the court. It is a warning, not an error: the judge may still offer the day.
export function HolidayNote({ name }: Readonly<{ name: string }>) {
  return (
    <span className="holiday-note">
      <KernIcon name="warning" size="small" />
      <span>Feiertag: {name}</span>
    </span>
  );
}

// Above the time slots, when at least one of them falls on a public holiday at the court.
export function HolidayAlert({ count }: Readonly<{ count: number }>) {
  if (count === 0) return null;
  return (
    <KernAlert
      type="warning"
      title={
        count === 1
          ? "Ein Zeitfenster liegt auf einem Feiertag."
          : `${count} Zeitfenster liegen auf einem Feiertag.`
      }
      message="Am Feiertag wird am Gericht in der Regel nicht verhandelt. Prüfen Sie, ob Sie das Zeitfenster anbieten möchten."
    />
  );
}

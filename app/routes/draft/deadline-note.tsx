import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import type { Holiday } from "~/core/domain/court/holidays.server";

import "./holiday-note.css";

// Warnings about the Rückmeldedatum while drafting. Like the holiday warnings they do not stop the
// judge: a deadline on a weekend and a time slot before the deadline are allowed.

// Why the Rückmeldedatum is not a working day at the court: the weekday of a weekend, or the
// public holiday.
export type DeadlineDay = { weekend: string; holiday?: undefined } | { holiday: Holiday };

export const BEFORE_DEADLINE_NOTE =
  "Dieses Zeitfenster liegt vor dem Ende des Rückmeldedatums. Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet.";

function WarningNote({ id, children }: Readonly<{ id?: string; children: string }>) {
  return (
    <span className="holiday-note" id={id}>
      <KernIcon name="warning" size="small" />
      <span>{children}</span>
    </span>
  );
}

const describeDeadlineDay = (day: DeadlineDay) => {
  if (!day.holiday) return `Das Rückmeldedatum ist ein ${day.weekend}.`;
  return day.holiday.certain
    ? `Das Rückmeldedatum ist ein Feiertag: ${day.holiday.name}.`
    : `Das Rückmeldedatum ist möglicherweise ein Feiertag: ${day.holiday.name}.`;
};

// "Das Rückmeldedatum ist ein Samstag." under the field.
export function DeadlineDayNote({ id, day }: Readonly<{ id: string; day: DeadlineDay }>) {
  return <WarningNote id={id}>{describeDeadlineDay(day)}</WarningNote>;
}

// Under the date of a time slot that starts before the Rückmeldedatum ends.
export function BeforeDeadlineNote() {
  return <WarningNote>{BEFORE_DEADLINE_NOTE}</WarningNote>;
}

// Above the time slots, when at least one of them starts before the Rückmeldedatum ends.
export function BeforeDeadlineAlert({ count }: Readonly<{ count: number }>) {
  if (count === 0) return null;
  return (
    <KernAlert
      type="warning"
      title={
        count === 1
          ? "Ein Zeitfenster liegt vor dem Ende des Rückmeldedatums."
          : `${count} Zeitfenster liegen vor dem Ende des Rückmeldedatums.`
      }
      message="Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet. Prüfen Sie das Rückmeldedatum und die Zeitfenster."
    />
  );
}

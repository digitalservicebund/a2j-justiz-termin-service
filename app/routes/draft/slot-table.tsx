import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { KernCell } from "~/components/shared/kern/KernTable";
import type { Holiday } from "~/core/domain/court/holidays.server";

import { DraftTable } from "./draft-table";
import { HolidayNote } from "./holiday-note";
import { MAX_SLOTS } from "./schema";
import type { SlotDescription } from "./slots";

// `holiday` is the public holiday at the court on the day of the slot, if any.
type SlotRow = SlotDescription & { id: string; holiday: Holiday | null };

type SlotTableProps = {
  slots: readonly SlotRow[];
  // The messages of the row with this index.
  rowErrors: (index: number) => string[];
  // A problem with the time slots as a whole.
  error?: string;
  // Offers a button that adds a suggested time slot.
  suggest?: boolean;
};

// The time slots of a draft, with the buttons to change them and to add one.
export function SlotTable({ slots, rowErrors, error, suggest }: Readonly<SlotTableProps>) {
  const full = slots.length >= MAX_SLOTS;
  const fullHint = `Sie können höchstens ${MAX_SLOTS} Zeitfenster angeben.`;
  return (
    <DraftTable
      caption="Zeitfenster"
      columns={["Datum", "Uhrzeit"]}
      rows={slots}
      empty="Sie haben keine Zeitfenster angegeben."
      renderCells={({ id, date, time, holiday }, index) => (
        <>
          <KernCell>
            {date}
            {holiday && <HolidayNote holiday={holiday} />}
          </KernCell>
          <KernCell>
            {time}
            {rowErrors(index).map((message, position) => (
              <ErrorMessage id={`slot-${id}-error-${position}`} key={message}>
                {message}
              </ErrorMessage>
            ))}
          </KernCell>
        </>
      )}
      actions={({ id, date, time }) => {
        const label = `Zeitfenster ${date}, ${time}`;
        return [
          { intent: { command: "edit-slot", id }, icon: "edit", label: `${label} bearbeiten` },
          {
            intent: { command: "copy-slot", id },
            icon: "content-copy",
            label: `${label} kopieren`,
          },
          { intent: { command: "delete-slot", id }, icon: "delete", label: `${label} löschen` },
        ];
      }}
      add={{
        intent: { command: "add-slot" },
        label: "Zeitfenster hinzufügen",
        limit: full,
        hint: fullHint,
        hintId: "add-hint",
      }}
      more={
        suggest
          ? {
              intent: { command: "suggest-slot" },
              label: "Zeitfenster vorschlagen",
              icon: "calendar-today",
              limit: full,
              // Both buttons are disabled for the same reason, so one hint describes both.
              hint: fullHint,
              hintId: "add-hint",
            }
          : undefined
      }
      error={error ? { id: "slots-error", message: error } : undefined}
    />
  );
}

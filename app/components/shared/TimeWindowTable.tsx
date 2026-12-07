import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "./kern/KernTable";

import "./TimeWindowTable.css";

// One time window as a row: "Donnerstag, 17. September 2026" and "10:00 bis 14:00". The key tells
// rows apart, as two windows can share a day.
export type TimeWindowRow = { key: string; date: string; time: string };

// The time windows of a Terminumfrage, read-only, one row per window in the order given. A day
// with two windows appears twice, so every row reads on its own.
export function TimeWindowTable({
  windows,
  caption = "Zeitfenster",
}: Readonly<{ windows: TimeWindowRow[]; caption?: string }>) {
  return (
    <div className="time-window-table">
      <KernTable caption={caption} hideCaption striped className="kern-w-full">
        <KernTableHead>
          <KernRow>
            <KernColumn>Datum</KernColumn>
            <KernColumn>Uhrzeit</KernColumn>
          </KernRow>
        </KernTableHead>
        <KernTableBody>
          {windows.map(({ key, date, time }) => (
            <KernRow key={key}>
              <KernCell>{date}</KernCell>
              <KernCell>{time}</KernCell>
            </KernRow>
          ))}
        </KernTableBody>
      </KernTable>
    </div>
  );
}

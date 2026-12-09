import { ArrowLink } from "./ArrowLink";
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
// rows apart, as two windows can share a day. With `href`, the row links to the page of the window.
export type TimeWindowRow = { key: string; date: string; time: string; href?: string };

// The time windows of a Terminanfrage, read-only, one row per window in the order given. A day
// with two windows appears twice, so every row reads on its own. Windows with a page get the column
// "Aktionen" with an arrow to it.
export function TimeWindowTable({
  windows,
  caption = "Zeitfenster",
}: Readonly<{ windows: TimeWindowRow[]; caption?: string }>) {
  const linked = windows.some(({ href }) => href);
  return (
    <div className="time-window-table">
      <KernTable caption={caption} hideCaption striped className="kern-w-full">
        <KernTableHead>
          <KernRow>
            <KernColumn>Datum</KernColumn>
            <KernColumn>Uhrzeit</KernColumn>
            {linked && <KernColumn variant="action">Aktionen</KernColumn>}
          </KernRow>
        </KernTableHead>
        <KernTableBody>
          {windows.map(({ key, date, time, href }) => (
            <KernRow key={key}>
              <KernCell>{date}</KernCell>
              <KernCell>{time}</KernCell>
              {linked && (
                <KernCell variant="action">
                  {href && <ArrowLink to={href} label={`Zeitfenster ${date}, ${time} ansehen`} />}
                </KernCell>
              )}
            </KernRow>
          ))}
        </KernTableBody>
      </KernTable>
    </div>
  );
}

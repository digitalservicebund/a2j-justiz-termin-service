import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import { TimeWindowTable } from "~/components/shared/TimeWindowTable";

describe("TimeWindowTable", () => {
  it("shows one row per window with its date and time, also when two share a day", () => {
    render(
      <TimeWindowTable
        windows={[
          { key: "a", date: "Montag, 21. September 2026", time: "09:00 bis 11:00" },
          { key: "b", date: "Montag, 21. September 2026", time: "15:30 bis 17:00" },
        ]}
      />,
    );

    const table = screen.getByRole("table", { name: "Zeitfenster" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Datum", "Uhrzeit"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["Montag, 21. September 2026", "09:00 bis 11:00"],
      ["Montag, 21. September 2026", "15:30 bis 17:00"],
    ]);
  });

  it("links each window to its page in the column „Aktionen“", () => {
    render(
      <MemoryRouter>
        <TimeWindowTable
          windows={[
            {
              key: "a",
              date: "Montag, 21. September 2026",
              time: "09:00 bis 11:00",
              href: "/overview/a1/zeitfenster/a/rueckmeldungen",
            },
          ]}
        />
      </MemoryRouter>,
    );

    const table = screen.getByRole("table", { name: "Zeitfenster" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Datum", "Uhrzeit", "Aktionen"]);
    expect(
      within(table).getByRole("link", {
        name: "Zeitfenster Montag, 21. September 2026, 09:00 bis 11:00 ansehen",
      }),
    ).toHaveAttribute("href", "/overview/a1/zeitfenster/a/rueckmeldungen");
  });

  it("takes another name", () => {
    render(<TimeWindowTable caption="Ihre Zeitfenster" windows={[]} />);
    expect(screen.getByRole("table", { name: "Ihre Zeitfenster" })).toBeInTheDocument();
  });
});

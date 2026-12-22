import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { KernCell } from "~/components/shared/kern/KernTable";

import { DraftTable } from "./draft-table";

type Row = { id: string; name: string };

function renderTable({
  rows = [],
  limit = false,
  error,
}: { rows?: Row[]; limit?: boolean; error?: { id: string; message: string } } = {}) {
  return render(
    <form>
      <DraftTable
        heading={<h2>Personen einladen</h2>}
        caption="Personen"
        columns={["Name"]}
        rows={rows}
        renderCells={({ name }) => <KernCell>{name}</KernCell>}
        actions={({ id, name }) => [
          { intent: { command: "edit-person", id }, icon: "edit", label: `${name} bearbeiten` },
          { intent: { command: "delete-person", id }, icon: "delete", label: `${name} löschen` },
        ]}
        add={{
          buttons: [
            { intent: { command: "add-person-safe-id" }, label: "Person mit SAFE-ID hinzufügen" },
            {
              intent: { command: "add-person-email" },
              label: "Person mit E-Mail-Adresse hinzufügen",
            },
          ],
          limit,
          hint: "Höchstens zwei Personen.",
          hintId: "add-hint",
        }}
        error={error}
      />
    </form>,
  );
}

describe("DraftTable", () => {
  it("shows no table without rows, only the heading and the add buttons", () => {
    renderTable();

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Personen einladen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Person mit SAFE-ID hinzufügen" })).toBeEnabled();
  });

  it("names its columns once it has rows", () => {
    renderTable({ rows: [{ id: "p1", name: "Person A" }] });

    const table = screen.getByRole("table", { name: "Personen" });
    expect(within(table).getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Aktionen" })).toBeInTheDocument();
  });

  it("renders a row per entry with buttons that submit the row's intent", () => {
    renderTable({
      rows: [
        { id: "p1", name: "Person A" },
        { id: "p2", name: "Person B" },
      ],
    });

    const table = screen.getByRole("table", { name: "Personen" });
    expect(within(table).getByRole("cell", { name: "Person A" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Person A bearbeiten" })).toHaveAttribute(
      "value",
      "edit-person:p1",
    );
    const remove = screen.getByRole("button", { name: "Person B löschen" });
    expect(remove).toHaveAttribute("name", "intent");
    expect(remove).toHaveAttribute("value", "delete-person:p2");
    expect(remove).toHaveAttribute("type", "submit");
  });

  it("offers each add button while the table has room", () => {
    renderTable();

    const safeId = screen.getByRole("button", { name: "Person mit SAFE-ID hinzufügen" });
    expect(safeId).toBeEnabled();
    expect(safeId).toHaveAttribute("name", "intent");
    expect(safeId).toHaveAttribute("value", "add-person-safe-id");
    expect(safeId).not.toHaveAttribute("aria-describedby");
    expect(
      screen.getByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    ).toHaveAttribute("value", "add-person-email");
    expect(screen.queryByText("Höchstens zwei Personen.")).not.toBeInTheDocument();
  });

  it("disables every add button and explains why when the table is full", () => {
    renderTable({ limit: true });

    for (const name of ["Person mit SAFE-ID hinzufügen", "Person mit E-Mail-Adresse hinzufügen"]) {
      const add = screen.getByRole("button", { name });
      expect(add).toBeDisabled();
      expect(add).toHaveAccessibleDescription("Höchstens zwei Personen.");
    }
    expect(screen.getAllByText("Höchstens zwei Personen.")).toHaveLength(1);
  });

  it("shows a problem with the whole table under the add buttons and marks them with the heading", () => {
    const { container } = renderTable({
      rows: [{ id: "p1", name: "Person A" }],
      error: { id: "people-error", message: "Geben Sie eine Person an" },
    });

    const message = screen.getByRole("alert");
    expect(message).toHaveTextContent("Geben Sie eine Person an");
    expect(message).toHaveAttribute("id", "people-error");
    const group = container.querySelector(".create-termin__error-group");
    expect(group).toHaveClass("kern-fieldset--error");
    expect(group).toContainElement(screen.getByRole("heading", { name: "Personen einladen" }));
    expect(group).toContainElement(
      screen.getByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    );
    expect(group).toContainElement(message);
    // The table stays outside the error border, below the message.
    const table = screen.getByRole("table", { name: "Personen" });
    expect(group).not.toContainElement(table);
    expect(message.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("leaves the group unmarked without a problem", () => {
    const { container } = renderTable();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(container.querySelector(".create-termin__error-group")).not.toHaveClass(
      "kern-fieldset--error",
    );
  });
});

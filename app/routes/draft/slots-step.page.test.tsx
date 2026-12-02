import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { describe, expect, it, vi } from "vitest";

import type { Holiday } from "~/core/domain/court/holidays.server";

import CreateTerminSlots, { type loader } from "./slots-step";

vi.mock("~/database/database", () => ({ getDb: () => ({}) }));

type LoaderData = Awaited<ReturnType<typeof loader>>;

const slot = (id: string, day: number, holiday: Holiday | null = null) => ({
  id,
  date: `${day}. Januar 2099`,
  time: "09:00 bis 10:00",
  holiday,
});

const loaded = (overrides: Partial<LoaderData> = {}): LoaderData => ({
  user: { id: "j1", name: "Judge A", email: "judge.a@example.com", roles: ["richter"] },
  id: "d1",
  minDurationMinutes: 30,
  slots: [slot("s5", 5), slot("s6", 6)],
  notice: null,
  withoutSitzungstage: false,
  ...overrides,
});

function renderPage(data: LoaderData, action?: () => unknown) {
  const Stub = createRoutesStub([
    {
      path: "/overview/:appointmentId/zeitfenster",
      Component: CreateTerminSlots,
      loader: () => data,
      action,
    },
  ]);
  render(<Stub initialEntries={["/overview/d1/zeitfenster"]} />);
}

describe("CreateTerminSlots", () => {
  it("is the second step and lists the time slots with buttons to add and suggest one", async () => {
    renderPage(loaded());

    expect(
      await screen.findByRole("heading", { level: 1, name: "Geben Sie die Zeitfenster an" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Schritt 2 von 2")).toBeInTheDocument();
    expect(screen.getByText(/Mindestdauer der Verhandlung: 30 Minuten\./)).toBeInTheDocument();
    const rows = within(screen.getByRole("table", { name: "Zeitfenster" })).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: "Zeitfenster 5. Januar 2099, 09:00 bis 10:00 löschen" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zeitfenster hinzufügen" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Zeitfenster vorschlagen" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Zurück" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Weiter" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("warns about a slot the judge put on a public holiday at the court", async () => {
    renderPage(
      loaded({
        slots: [slot("s5", 5), slot("s6", 6, { name: "Heilige Drei Könige", certain: true })],
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ein Zeitfenster liegt auf einem Feiertag.",
    );
    const [, workingDay, holiday] = within(
      screen.getByRole("table", { name: "Zeitfenster" }),
    ).getAllByRole("row");
    expect(workingDay).not.toHaveTextContent("Feiertag");
    expect(holiday).toHaveTextContent("Feiertag: Heilige Drei Könige");
  });

  it("disables adding and suggesting once there are twenty slots, and says why", async () => {
    const slots = Array.from({ length: 20 }, (_, index) => slot(`s${index}`, index + 1));
    renderPage(loaded({ slots }));

    const hint = "Sie können höchstens 20 Zeitfenster angeben.";
    const suggest = await screen.findByRole("button", { name: "Zeitfenster vorschlagen" });
    expect(suggest).toBeDisabled();
    expect(suggest).toHaveAccessibleDescription(hint);
    expect(screen.getByRole("button", { name: "Zeitfenster hinzufügen" })).toBeDisabled();
    expect(screen.getAllByText(hint)).toHaveLength(1);
  });

  it("shows the success notice of a suggestion", async () => {
    const title = "Wir haben Ihnen 4 Zeitfenster vorgeschlagen. Prüfen Sie sie.";
    renderPage(loaded({ notice: { type: "success", title } }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveClass("kern-alert--success");
  });

  it("warns when nothing could be suggested", async () => {
    const title =
      "Wir konnten kein weiteres passendes Zeitfenster finden. Fügen Sie eines selbst hinzu.";
    renderPage(loaded({ notice: { type: "warning", title } }));

    expect(await screen.findByRole("alert")).toHaveClass("kern-alert--warning");
  });

  it("links to the settings when the judge has no Sitzungstage", async () => {
    renderPage(loaded({ withoutSitzungstage: true }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("montags bis freitags zwischen 9 und 18 Uhr");
    expect(
      within(alert).getByRole("link", {
        name: "Legen Sie Ihre Sitzungstage in den Einstellungen fest",
      }),
    ).toHaveAttribute("href", "/einstellungen");
  });

  it("shows what keeps the slots from going on", async () => {
    renderPage(loaded({ slots: [slot("s5", 5)] }), () => ({
      errors: {
        slots: "Geben Sie mindestens zwei Zeitfenster an.",
        rows: { 0: { range: "Das Zeitfenster muss mindestens 90 Minuten lang sein." } },
      },
    }));

    await userEvent.setup().click(await screen.findByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByText("Geben Sie mindestens zwei Zeitfenster an."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Das Zeitfenster muss mindestens 90 Minuten lang sein."),
    ).toBeInTheDocument();
  });
});

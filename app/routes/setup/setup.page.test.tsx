import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireRole } from "~/adapters/session/session";
import {
  deleteSitzungstag,
  getHearingHours,
  listSitzungstage,
  setHearingHours,
} from "~/adapters/users/sitzungstage.server";

import SetupSchedule, { action, loader } from "./setup";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  deleteSitzungstag: vi.fn(),
  getHearingHours: vi.fn(),
  setHearingHours: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const renderPage = () => {
  const Stub = createRoutesStub([
    { path: "/einrichtung", Component: SetupSchedule, loader, action },
    { path: "/einrichtung/rueckmeldedatum", Component: () => <h1>Rückmeldedatum</h1> },
  ]);
  render(<Stub initialEntries={["/einrichtung"]} />);
};

const timesGroup = () =>
  screen.getByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });

describe("SetupSchedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue({
      id: "j1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    vi.mocked(getHearingHours).mockResolvedValue(null);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
  });

  it("asks for optional times and Sitzungstage, without a sidebar", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Optional: Geben Sie Ihre Verhandlungszeiten und Sitzungstage an",
      }),
    ).toBeVisible();
    expect(screen.getByText("Einrichtung", { selector: "p" })).toBeVisible();
    expect(timesGroup()).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 2, name: "Sitzungstage - Optional" }),
    ).toBeVisible();
    expect(screen.getByText("Sie haben keine Sitzungstage hinzugefügt.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Sitzungstag hinzufügen" })).toHaveAttribute(
      "href",
      "/einrichtung/sitzungstage/neu",
    );
    expect(screen.queryByRole("navigation", { name: "Bereiche" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Zurück" })).not.toBeInTheDocument();
  });

  it("lists the Sitzungstage with links to the setup's own form", async () => {
    vi.mocked(listSitzungstage).mockResolvedValue([
      {
        id: "s1",
        weekday: 2,
        hours: { start: Temporal.PlainTime.from("08:30"), end: Temporal.PlainTime.from("16:00") },
      },
    ]);
    renderPage();

    const table = await screen.findByRole("table", { name: "Sitzungstage" });
    expect(within(table).getByRole("cell", { name: "08:30 bis 16:00" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Sitzungstag Dienstag bearbeiten" })).toHaveAttribute(
      "href",
      "/einrichtung/sitzungstage/s1",
    );

    await userEvent.click(screen.getByRole("button", { name: "Sitzungstag Dienstag löschen" }));
    await vi.waitFor(() =>
      expect(deleteSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", "s1"),
    );
    expect(setHearingHours).not.toHaveBeenCalled();
  });

  it("goes on with Weiter, also with empty fields", async () => {
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Weiter" }));

    expect(await screen.findByRole("heading", { name: "Rückmeldedatum" })).toBeVisible();
    expect(setHearingHours).toHaveBeenCalledWith({ db: true }, "j1", null);
  });

  it("shows the problem next to the times and keeps what was typed", async () => {
    renderPage();

    await screen.findByRole("button", { name: "Weiter" });
    const [startHour] = within(timesGroup()).getAllByRole("textbox");
    await userEvent.type(startHour!, "30");
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));

    await waitFor(() =>
      expect(timesGroup()).toHaveAccessibleDescription(
        "Ihre Eingabe wird standardmäßig für Terminanfragen übernommen. Geben Sie eine gültige Startzeit und Endzeit an",
      ),
    );
    expect(within(timesGroup()).getAllByRole("textbox")[0]).toHaveValue("30");
    expect(setHearingHours).not.toHaveBeenCalled();
  });
});

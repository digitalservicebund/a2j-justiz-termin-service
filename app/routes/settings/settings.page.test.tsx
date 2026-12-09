import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireRole } from "~/adapters/session/session";
import { listPilotFeatures, setPilotFeatures } from "~/adapters/users/pilot-features.server";
import {
  getCourt,
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
  setResponseWorkingDays,
} from "~/adapters/users/richter.server";
import { deleteSitzungstag, listSitzungstage } from "~/adapters/users/sitzungstage.server";

import Settings, { action, loader } from "./settings";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  getCourt: vi.fn(),
  getNotificationSettings: vi.fn(),
  setNotificationSettings: vi.fn(),
  getResponseWorkingDays: vi.fn(),
  setResponseWorkingDays: vi.fn(),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  deleteSitzungstag: vi.fn(),
}));
vi.mock("~/adapters/users/pilot-features.server", () => ({
  listPilotFeatures: vi.fn(),
  setPilotFeatures: vi.fn(),
}));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const renderPage = () => {
  const Stub = createRoutesStub([
    { path: "/einstellungen", Component: Settings, loader, action },
    { path: "/einstellungen/sitzungstage/:id", Component: () => <h1>Sitzungstag</h1> },
  ]);
  render(<Stub initialEntries={["/einstellungen"]} />);
};

const formOf = (element: HTMLElement) => {
  const form = element.closest("form");
  if (!form) throw new Error("Not in a form");
  return form;
};

const PILOT_LABEL = "Datum und Uhrzeit mit der Auswahl Ihres Browsers eingeben";
const FINISHED_LABEL = "E-Mail, wenn eine Terminanfrage abgeschlossen ist";
const EACH_ANSWER_LABEL = "E-Mail bei jeder Antwort einer beteiligten Person";
const FINISHED_HINT =
  "Alle Beteiligten haben geantwortet oder es gibt kein gemeinsames Zeitfenster mehr.";
const DEADLINE_LABEL = "Benachrichtigung, wenn das Rückmeldedatum erreicht wurde";
const WORKING_DAYS_LABEL = "Gewünschte Rückmeldung in Tagen";
const OFF_HINT = "Ohne diese E-Mail sehen Sie das Ergebnis nur in der Übersicht.";

const saveButtonOf = (field: HTMLElement) =>
  within(formOf(field)).getByRole("button", { name: "Speichern" });

describe("Settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue({
      id: "j1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });
    vi.mocked(listSitzungstage).mockResolvedValue([
      { id: "s1", weekday: 2, start: 10 * 60, end: 17 * 60 },
      { id: "s2", weekday: 4, start: 9 * 60, end: 16 * 60 },
    ]);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
    vi.mocked(getCourt).mockResolvedValue(null);
    vi.mocked(listPilotFeatures).mockResolvedValue([]);
    vi.mocked(getNotificationSettings).mockResolvedValue({
      onFinished: true,
      onEachAnswer: false,
      onDeadlineReached: true,
    });
    vi.mocked(getResponseWorkingDays).mockResolvedValue(3);
  });

  it("shows the Sitzungstage in a table with their times", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Sitzungstage und reguläre Verhandlungszeiten",
      }),
    ).toBeVisible();
    const table = screen.getByRole("table", {
      name: "Sitzungstage und reguläre Verhandlungszeiten",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Sitzungstag", "Reguläre Verhandlungszeiten", "Aktionen"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole("cell")
          .slice(0, 2)
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["Dienstag", "10:00 bis 17:00"],
      ["Donnerstag", "09:00 bis 16:00"],
    ]);
  });

  it("names the judge's court without a way to change it", async () => {
    vi.mocked(getCourt).mockResolvedValue("B2402");
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Gericht" })).toBeVisible();
    expect(
      screen.getByText(
        "Ihr Gericht: Amtsgericht Biberach an der Riß. Änderungen nimmt die Administration vor.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("tells a judge without a court to ask the administration", async () => {
    renderPage();

    expect(
      await screen.findByText(
        "Ihnen ist noch kein Gericht zugeordnet. Bitte wenden Sie sich an die Administration.",
      ),
    ).toBeVisible();
  });

  it("links each row to its form and the add button to a new one", async () => {
    renderPage();

    expect(
      await screen.findByRole("link", {
        name: "Sitzungstag Dienstag, 10:00 bis 17:00 bearbeiten",
      }),
    ).toHaveAttribute("href", "/einstellungen/sitzungstage/s1");
    expect(screen.getByRole("link", { name: "Sitzungstag hinzufügen" })).toHaveAttribute(
      "href",
      "/einstellungen/sitzungstage/neu",
    );
  });

  it("deletes a row with its button", async () => {
    renderPage();

    await userEvent.click(
      await screen.findByRole("button", {
        name: "Sitzungstag Donnerstag, 09:00 bis 16:00 löschen",
      }),
    );

    await vi.waitFor(() =>
      expect(deleteSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", "s2"),
    );
  });

  it("says so when there are no Sitzungstage, and still offers to add one", async () => {
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByRole("cell", { name: "Sie haben keine Sitzungstage hinzugefügt." }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /löschen/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sitzungstag hinzufügen" })).toBeVisible();
  });

  it("marks the settings as the current page of the navigation", async () => {
    renderPage();

    const nav = await screen.findByRole("navigation", { name: "Bereiche" });
    expect(within(nav).getByRole("link", { name: "Einstellungen" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("offers the pilot features with what they do", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Pilotfunktionen" })).toBeVisible();
    const checkbox = screen.getByRole("checkbox", { name: PILOT_LABEL });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveAccessibleDescription(
      "Statt Tag, Monat, Jahr, Stunde und Minute einzeln einzutippen, nutzen Sie die Datums- und Uhrzeitauswahl Ihres Browsers.",
    );
  });

  it("shows a switched-on pilot feature as checked", async () => {
    vi.mocked(listPilotFeatures).mockResolvedValue(["native-date-time"]);
    renderPage();

    expect(await screen.findByRole("checkbox", { name: PILOT_LABEL })).toBeChecked();
  });

  it("saves the pilot features and says so", async () => {
    renderPage();

    const checkbox = await screen.findByRole("checkbox", { name: PILOT_LABEL });
    await userEvent.click(checkbox);
    await userEvent.click(within(formOf(checkbox)).getByRole("button", { name: "Speichern" }));

    await vi.waitFor(() =>
      expect(setPilotFeatures).toHaveBeenCalledWith({ db: true }, "j1", ["native-date-time"]),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ihre Pilotfunktionen wurden gespeichert.",
    );
  });

  describe("e-mail notifications", () => {
    it("offers the e-mail about finished Terminanfragen, checked by default, with what it means", async () => {
      renderPage();

      expect(
        await screen.findByRole("heading", { level: 2, name: "E-Mail-Benachrichtigungen" }),
      ).toBeVisible();
      const finished = screen.getByRole("checkbox", { name: FINISHED_LABEL });
      expect(finished).toBeChecked();
      expect(finished).toHaveAccessibleDescription(FINISHED_HINT);
      expect(screen.getByRole("checkbox", { name: EACH_ANSWER_LABEL })).not.toBeChecked();
      expect(screen.getByRole("checkbox", { name: DEADLINE_LABEL })).toBeChecked();
      expect(screen.queryByText(OFF_HINT)).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("says what the judge misses with the finished e-mail switched off", async () => {
      vi.mocked(getNotificationSettings).mockResolvedValue({
        onFinished: false,
        onEachAnswer: false,
        onDeadlineReached: false,
      });
      renderPage();

      const finished = await screen.findByRole("checkbox", { name: FINISHED_LABEL });
      expect(finished).not.toBeChecked();
      expect(finished).toHaveAccessibleDescription(`${FINISHED_HINT} ${OFF_HINT}`);
      expect(screen.getByRole("checkbox", { name: EACH_ANSWER_LABEL })).not.toBeChecked();
      expect(screen.getByRole("checkbox", { name: DEADLINE_LABEL })).not.toBeChecked();
    });

    it("saves the checked e-mails with their own button and says so", async () => {
      renderPage();

      const finished = await screen.findByRole("checkbox", { name: FINISHED_LABEL });
      await userEvent.click(finished);
      await userEvent.click(screen.getByRole("checkbox", { name: EACH_ANSWER_LABEL }));
      const form = formOf(finished);
      expect(within(form).queryByRole("checkbox", { name: PILOT_LABEL })).not.toBeInTheDocument();
      await userEvent.click(within(form).getByRole("button", { name: "Speichern" }));

      await vi.waitFor(() =>
        expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
          onFinished: false,
          onEachAnswer: true,
          onDeadlineReached: true,
        }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Ihre E-Mail-Benachrichtigungen wurden gespeichert.",
      );
    });
  });
  describe("Rückmeldedatum", () => {
    it("shows the number of working days the judge chose", async () => {
      vi.mocked(getResponseWorkingDays).mockResolvedValue(8);
      renderPage();

      expect(
        await screen.findByRole("heading", { level: 2, name: "Rückmeldedatum" }),
      ).toBeVisible();
      expect(screen.getByRole("textbox", { name: WORKING_DAYS_LABEL })).toHaveValue("8");
      expect(
        screen.getByText(
          /den letzten dieser Tage vor, heute mitgezählt\. Wochenenden und Feiertage am Gericht zählen/,
        ),
      ).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("saves the number with its own button and says so", async () => {
      renderPage();

      const field = await screen.findByRole("textbox", { name: WORKING_DAYS_LABEL });
      await userEvent.clear(field);
      await userEvent.type(field, "10");
      await userEvent.click(saveButtonOf(field));

      await vi.waitFor(() =>
        expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 10),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Ihr Rückmeldedatum wurde gespeichert.",
      );
    });

    it("shows what was typed and the problem when the number is out of range", async () => {
      renderPage();

      const field = await screen.findByRole("textbox", { name: WORKING_DAYS_LABEL });
      await userEvent.clear(field);
      await userEvent.type(field, "61");
      await userEvent.click(saveButtonOf(field));

      expect(
        await screen.findByText("Bitte geben Sie eine Zahl zwischen 1 und 60 ein."),
      ).toBeVisible();
      const again = screen.getByRole("textbox", { name: WORKING_DAYS_LABEL });
      expect(again).toHaveValue("61");
      expect(again).toBeInvalid();
      expect(setResponseWorkingDays).not.toHaveBeenCalled();
      expect(screen.queryByText("Ihr Rückmeldedatum wurde gespeichert.")).not.toBeInTheDocument();
    });
  });
});

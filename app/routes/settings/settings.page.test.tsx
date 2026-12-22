import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireRole } from "~/adapters/session/session";
import {
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
  setResponseWorkingDays,
} from "~/adapters/users/richter.server";
import {
  deleteSitzungstag,
  getHearingHours,
  listSitzungstage,
  setHearingHours,
} from "~/adapters/users/sitzungstage.server";

import Settings, { action, loader } from "./settings";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  getNotificationSettings: vi.fn(),
  setNotificationSettings: vi.fn(),
  getResponseWorkingDays: vi.fn(),
  setResponseWorkingDays: vi.fn(),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  deleteSitzungstag: vi.fn(),
  getHearingHours: vi.fn(),
  setHearingHours: vi.fn(),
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
const FINISHED_LABEL = "Wenn alle Verfahrensbeteiligten geantwortet haben";
const EACH_ANSWER_LABEL = "Bei jeder Antwort der Verfahrensbeteiligten";
const DEADLINE_LABEL = "Wenn das Rückmeldedatum erreicht wurde";
const WORKING_DAYS_LABEL = "Gewünschte Rückmeldung in Arbeitstagen (Montag bis Freitag)";
const OFF_HINT = "Ohne diese E-Mail sehen Sie das Ergebnis nur in der Übersicht.";

const fieldset = () => screen.getByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });

const HOURS_HINT = "Ihre Eingabe wird standardmäßig für Terminanfragen übernommen.";

// With JavaScript the sections save themselves without a word; Speichern and "Gespeichert" are only
// there without it.
const noSavedNote = () => expect(screen.queryByText("Gespeichert")).not.toBeInTheDocument();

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
      { id: "s1", weekday: 2, hours: null },
      {
        id: "s2",
        weekday: 4,
        hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("16:00") },
      },
    ]);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
    vi.mocked(getHearingHours).mockResolvedValue(null);
    vi.mocked(getNotificationSettings).mockResolvedValue({
      onFinished: true,
      onEachAnswer: false,
      onDeadlineReached: true,
    });
    vi.mocked(getResponseWorkingDays).mockResolvedValue(3);
  });

  it("shows the Sitzungstage in a table with their Abweichende Verhandlungszeiten", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Verhandlungszeiten und Sitzungstage",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 3, name: "Sitzungstage - Optional" }),
    ).toBeVisible();
    const table = screen.getByRole("table", { name: "Sitzungstage" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Sitzungstag", "Abweichende Verhandlungszeiten", "Aktionen"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole("cell")
          .slice(0, 2)
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["Dienstag", ""],
      ["Donnerstag", "09:00 bis 16:00"],
    ]);
  });

  describe("Verhandlungszeiten", () => {
    it("shows the saved times", async () => {
      vi.mocked(getHearingHours).mockResolvedValue({
        start: Temporal.PlainTime.from("08:30"),
        end: Temporal.PlainTime.from("16:00"),
      });
      renderPage();

      await screen.findByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
      expect(
        within(fieldset())
          .getAllByRole("textbox")
          .map((input) => (input as HTMLInputElement).value),
      ).toEqual(["08", "30", "16", "00"]);
    });

    it("explains what they are for", async () => {
      renderPage();

      await screen.findByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
      expect(fieldset()).toHaveAccessibleDescription(HOURS_HINT);
      expect(screen.queryByRole("button", { name: "Speichern" })).not.toBeInTheDocument();
    });

    it("saves them by themselves once both times are complete, without a word", async () => {
      renderPage();

      await screen.findByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
      const [startHour, startMinute, endHour, endMinute] =
        within(fieldset()).getAllByRole("textbox");
      await userEvent.type(startHour!, "08");
      await userEvent.type(startMinute!, "30");
      await userEvent.type(endHour!, "16");
      await userEvent.type(endMinute!, "00");

      await vi.waitFor(() =>
        expect(setHearingHours).toHaveBeenCalledWith({ db: true }, "j1", {
          start: Temporal.PlainTime.from("08:30"),
          end: Temporal.PlainTime.from("16:00"),
        }),
      );
      expect(setHearingHours).toHaveBeenCalledTimes(1);
      noSavedNote();
    });

    it("shows the problem with what was typed and saves nothing", async () => {
      renderPage();

      await screen.findByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
      const [startHour, startMinute] = within(fieldset()).getAllByRole("textbox");
      await userEvent.type(startHour!, "08");
      await userEvent.type(startMinute!, "30");
      // Leaving the times saves them as they are.
      await userEvent.click(document.body);

      expect(await screen.findByText("Geben Sie eine gültige Endzeit an")).toBeVisible();
      expect(fieldset()).toHaveAccessibleDescription(
        `${HOURS_HINT} Geben Sie eine gültige Endzeit an`,
      );
      noSavedNote();
      expect(within(fieldset()).getAllByRole("textbox")[0]).toHaveValue("08");
      expect(setHearingHours).not.toHaveBeenCalled();
    });
  });

  it("shows neither the court nor pilot features", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Rückmeldedatum" })).toBeVisible();
    expect(screen.queryByRole("heading", { level: 2, name: "Gericht" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ihr Gericht/)).not.toBeInTheDocument();
    expect(screen.queryByText(/kein Gericht zugeordnet/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Pilotfunktionen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: PILOT_LABEL })).not.toBeInTheDocument();
  });

  it("links each row to its form and the add button to a new one", async () => {
    renderPage();

    expect(
      await screen.findByRole("link", {
        name: "Sitzungstag Dienstag bearbeiten",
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
        name: "Sitzungstag Donnerstag löschen",
      }),
    );

    await vi.waitFor(() =>
      expect(deleteSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", "s2"),
    );
  });

  it("says so when there are no Sitzungstage, and still offers to add one", async () => {
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Sie haben keine Sitzungstage hinzugefügt.")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Sitzungstage" })).not.toBeInTheDocument();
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

  describe("e-mail notifications", () => {
    it("offers the e-mail once everyone answered, checked by default", async () => {
      renderPage();

      expect(
        await screen.findByRole("heading", { level: 2, name: "E-Mail-Benachrichtigungen" }),
      ).toBeVisible();
      const finished = screen.getByRole("checkbox", { name: FINISHED_LABEL });
      expect(finished).toBeChecked();
      expect(finished).not.toHaveAccessibleDescription();
      expect(screen.getByRole("checkbox", { name: EACH_ANSWER_LABEL })).not.toBeChecked();
      expect(screen.getByRole("checkbox", { name: DEADLINE_LABEL })).toBeChecked();
      expect(screen.queryByText(OFF_HINT)).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(
        screen
          .getByRole("group", { name: "E-Mail-Benachrichtigungen" })
          .querySelectorAll("input[type=checkbox]"),
      ).toHaveLength(3);
      expect(
        within(screen.getByRole("group", { name: "E-Mail-Benachrichtigungen" }))
          .getAllByRole("checkbox")
          .map((box) => box.getAttribute("id")),
      ).toEqual([
        "benachrichtigung-rueckmeldedatum-erreicht",
        "benachrichtigung-abgeschlossen",
        "benachrichtigung-jede-antwort",
      ]);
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
      expect(finished).toHaveAccessibleDescription(OFF_HINT);
      expect(screen.getByRole("checkbox", { name: EACH_ANSWER_LABEL })).not.toBeChecked();
      expect(screen.getByRole("checkbox", { name: DEADLINE_LABEL })).not.toBeChecked();
    });

    it("saves the checked e-mails by themselves", async () => {
      renderPage();

      const finished = await screen.findByRole("checkbox", { name: FINISHED_LABEL });
      await userEvent.click(finished);
      await userEvent.click(screen.getByRole("checkbox", { name: EACH_ANSWER_LABEL }));
      const form = formOf(finished);
      expect(within(form).queryByRole("checkbox", { name: PILOT_LABEL })).not.toBeInTheDocument();

      await vi.waitFor(() =>
        expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
          onFinished: false,
          onEachAnswer: true,
          onDeadlineReached: true,
        }),
      );
      noSavedNote();
    });
  });
  describe("Rückmeldedatum", () => {
    it("shows the number of working days the judge chose", async () => {
      vi.mocked(getResponseWorkingDays).mockResolvedValue(8);
      renderPage();

      expect(
        await screen.findByRole("heading", { level: 2, name: "Rückmeldedatum" }),
      ).toBeVisible();
      expect(screen.getByRole("spinbutton", { name: WORKING_DAYS_LABEL })).toHaveValue(8);
      expect(
        screen.getByText(
          /den letzten dieser Tage vor, heute mitgezählt\. Wochenenden und Feiertage am Gericht zählen/,
        ),
      ).toBeVisible();
      expect(
        screen.getByText(
          "Verfahrensbeteiligte werden am letzten Tag daran erinnert, ihre Verfügbarkeiten zu teilen.",
        ),
      ).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("saves the number by itself after each step or typing", async () => {
      renderPage();

      const more = await screen.findByRole("button", { name: "Einen Werktag mehr" });
      await userEvent.click(more);
      const field = screen.getByRole("spinbutton", { name: WORKING_DAYS_LABEL });
      expect(field).toHaveValue(4);
      await vi.waitFor(() =>
        expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 4),
      );
      noSavedNote();
      expect(more).toHaveFocus();

      await userEvent.clear(field);
      await userEvent.type(field, "10");
      await vi.waitFor(() =>
        expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 10),
      );
    });

    it("shows what was typed and the problem when the number is out of range", async () => {
      renderPage();

      const field = await screen.findByRole("spinbutton", { name: WORKING_DAYS_LABEL });
      await userEvent.clear(field);
      await userEvent.type(field, "61");

      expect(
        await screen.findByText("Bitte geben Sie eine Zahl zwischen 1 und 60 ein"),
      ).toBeVisible();
      const again = screen.getByRole("spinbutton", { name: WORKING_DAYS_LABEL });
      expect(again).toHaveValue(61);
      expect(again).toBeInvalid();
      expect(setResponseWorkingDays).not.toHaveBeenCalled();
      noSavedNote();
    });
  });
});

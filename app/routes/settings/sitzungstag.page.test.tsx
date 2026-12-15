import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireRole } from "~/adapters/session/session";
import {
  addSitzungstag,
  listSitzungstage,
  updateSitzungstag,
} from "~/adapters/users/sitzungstage.server";
import * as setupRoute from "~/routes/setup/sitzungstag";

import { messages } from "./schema";
import SitzungstagPage, { action, loader } from "./sitzungstag";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  addSitzungstag: vi.fn(),
  updateSitzungstag: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const renderPage = (id = "neu") => {
  const Stub = createRoutesStub([
    {
      path: "/einstellungen/sitzungstage/:sitzungstagId",
      Component: SitzungstagPage,
      loader,
      action,
    },
    { path: "/einstellungen", Component: () => <h1>Einstellungen</h1> },
  ]);
  render(<Stub initialEntries={[`/einstellungen/sitzungstage/${id}`]} />);
};

const renderSetupPage = (id = "neu") => {
  const Stub = createRoutesStub([
    {
      path: "/einrichtung/sitzungstage/:sitzungstagId",
      Component: setupRoute.default,
      loader: setupRoute.loader,
      action: setupRoute.action,
    },
    { path: "/einrichtung", Component: () => <h1>Einrichtung</h1> },
  ]);
  render(<Stub initialEntries={[`/einrichtung/sitzungstage/${id}`]} />);
};

const weekdays = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag"];

async function fillTimes(start: [string, string], end: [string, string]) {
  const [startHour, endHour] = screen.getAllByRole("textbox", { name: "Stunde" });
  const [startMinute, endMinute] = screen.getAllByRole("textbox", { name: "Minute" });
  for (const [input, value] of [
    [startHour, start[0]],
    [startMinute, start[1]],
    [endHour, end[0]],
    [endMinute, end[1]],
  ] as const) {
    await userEvent.clear(input!);
    if (value) await userEvent.type(input!, value);
  }
}

describe("SitzungstagPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue({
      id: "j1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });
    vi.mocked(listSitzungstage).mockResolvedValue([
      {
        id: "s1",
        weekday: 4,
        hours: { start: Temporal.PlainTime.from("08:00"), end: Temporal.PlainTime.from("17:00") },
      },
    ]);
    vi.mocked(addSitzungstag).mockResolvedValue({ id: "s2", weekday: 2, hours: null });
    vi.mocked(updateSitzungstag).mockResolvedValue(true);
  });

  it("asks for the weekday, Monday to Friday, and optional times of its own", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "An welchem Tag und zu welchen Zeiten verhandeln Sie üblicherweise?",
      }),
    ).toBeVisible();
    expect(screen.getByText("Einstellungen", { selector: "p" })).toBeVisible();
    const day = screen.getByRole("group", { name: "Sitzungstag" });
    expect(
      within(day)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("value")),
    ).toEqual(["1", "2", "3", "4", "5"]);
    for (const weekday of weekdays) {
      expect(within(day).getByRole("radio", { name: weekday })).not.toBeChecked();
    }
    const times = screen.getByRole("group", { name: "Abweichende Verhandlungszeiten - Optional" });
    expect(within(times).getByRole("group", { name: "Beginn" })).toBeVisible();
    expect(within(times).getByRole("group", { name: "Ende" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute(
      "href",
      "/einstellungen",
    );
  });

  it("fills in a saved Sitzungstag", async () => {
    renderPage("s1");

    expect(await screen.findByRole("radio", { name: "Donnerstag" })).toBeChecked();
    expect(
      screen
        .getAllByRole("textbox", { name: "Stunde" })
        .map((input) => (input as HTMLInputElement).value),
    ).toEqual(["08", "17"]);
    expect(
      screen
        .getAllByRole("textbox", { name: "Minute" })
        .map((input) => (input as HTMLInputElement).value),
    ).toEqual(["00", "00"]);
  });

  it("saves a new Sitzungstag and goes back to the settings", async () => {
    renderPage();

    await userEvent.click(await screen.findByRole("radio", { name: "Dienstag" }));
    await fillTimes(["9", "30"], ["12", "00"]);
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

    expect(await screen.findByRole("heading", { name: "Einstellungen" })).toBeVisible();
    expect(addSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", {
      weekday: 2,
      hours: { start: Temporal.PlainTime.from("09:30"), end: Temporal.PlainTime.from("12:00") },
    });
  });

  it("saves a Sitzungstag without times of its own", async () => {
    renderPage();

    await userEvent.click(await screen.findByRole("radio", { name: "Freitag" }));
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

    expect(await screen.findByRole("heading", { name: "Einstellungen" })).toBeVisible();
    expect(addSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", { weekday: 5, hours: null });
  });

  it("shows what is missing next to the fields and keeps what was typed", async () => {
    renderPage();

    await screen.findByRole("radio", { name: "Montag" });
    await fillTimes(["9", "00"], ["", ""]);
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

    // The group is there before the form is sent: wait for the action's errors, not for the group.
    const day = screen.getByRole("group", { name: "Sitzungstag" });
    await waitFor(() => expect(day).toHaveAccessibleDescription(messages.weekday));
    const times = screen.getByRole("group", { name: "Abweichende Verhandlungszeiten - Optional" });
    expect(times).toHaveAccessibleDescription(messages.end);
    expect(screen.getAllByRole("textbox", { name: "Stunde" })[0]).toHaveValue("9");
    expect(addSitzungstag).not.toHaveBeenCalled();
  });

  it("says when the weekday already is a Sitzungstag", async () => {
    renderPage();

    await userEvent.click(await screen.findByRole("radio", { name: "Donnerstag" }));
    await fillTimes(["16", "00"], ["18", "00"]);
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

    const day = screen.getByRole("group", { name: "Sitzungstag" });
    await waitFor(() =>
      expect(day).toHaveAccessibleDescription(messages.sameWeekday("Donnerstag")),
    );
    expect(screen.getByRole("radio", { name: "Donnerstag" })).toBeChecked();
    expect(addSitzungstag).not.toHaveBeenCalled();
  });

  it("says when the end is not after the start", async () => {
    renderPage();

    await userEvent.click(await screen.findByRole("radio", { name: "Montag" }));
    await fillTimes(["12", "00"], ["09", "00"]);
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

    expect(await screen.findByText(messages.range)).toBeVisible();
  });

  describe("in the setup", () => {
    it("says Einrichtung and goes back to the setup", async () => {
      renderSetupPage();

      expect(await screen.findByText("Einrichtung", { selector: "p" })).toBeVisible();
      expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute(
        "href",
        "/einrichtung",
      );
      expect(screen.queryByRole("navigation", { name: "Bereiche" })).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("radio", { name: "Montag" }));
      await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

      expect(await screen.findByRole("heading", { name: "Einrichtung" })).toBeVisible();
      expect(addSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", { weekday: 1, hours: null });
    });

    it("changes a saved Sitzungstag", async () => {
      renderSetupPage("s1");

      expect(await screen.findByRole("radio", { name: "Donnerstag" })).toBeChecked();
      await fillTimes(["", ""], ["", ""]);
      await userEvent.click(screen.getByRole("button", { name: "Speichern" }));

      expect(await screen.findByRole("heading", { name: "Einrichtung" })).toBeVisible();
      expect(updateSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", "s1", {
        weekday: 4,
        hours: null,
      });
    });
  });
});

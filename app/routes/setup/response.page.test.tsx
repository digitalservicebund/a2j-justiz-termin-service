import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireRole } from "~/adapters/session/session";
import {
  completeSetup,
  getResponseWorkingDays,
  setResponseWorkingDays,
} from "~/adapters/users/richter.server";

import SetupResponseDeadline, { action, loader } from "./response";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  completeSetup: vi.fn(),
  getResponseWorkingDays: vi.fn(),
  setResponseWorkingDays: vi.fn(),
}));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const LABEL = "Gewünschte Rückmeldung in Arbeitstagen (Montag bis Freitag)";

const renderPage = () => {
  const Stub = createRoutesStub([
    { path: "/einrichtung/rueckmeldedatum", Component: SetupResponseDeadline, loader, action },
    { path: "/einrichtung/abgeschlossen", Component: () => <h1>Abgeschlossen</h1> },
  ]);
  render(<Stub initialEntries={["/einrichtung/rueckmeldedatum"]} />);
};

describe("SetupResponseDeadline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue({
      id: "j1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });
    vi.mocked(getResponseWorkingDays).mockResolvedValue(5);
  });

  it("asks for the number of working days with the saved one and a way back", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Innerhalb von wie vielen Werktagen sollen Verfahrensbeteiligte standardmäßig spätestens ihre Verfügbarkeiten angeben?",
      }),
    ).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: LABEL })).toHaveValue(5);
    expect(screen.getByRole("link", { name: "Zurück" })).toHaveAttribute("href", "/einrichtung");
  });

  it("tells the judge about the reminder and the notifications around the Rückmeldedatum", async () => {
    renderPage();

    expect(
      await screen.findByText(
        /^Verfahrensbeteiligte werden am letzten Tag daran erinnert, ihre Verfügbarkeiten zu teilen\. Sobald das Rückmeldedatum erreicht wurde, werden Sie benachrichtigt\./,
      ),
    ).toBeVisible();
  });

  it("counts with the buttons and finishes the setup with Weiter", async () => {
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Einen Werktag weniger" }));
    await userEvent.click(screen.getByRole("button", { name: "Einen Werktag weniger" }));
    expect(screen.getByRole("spinbutton", { name: LABEL })).toHaveValue(3);
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));

    expect(await screen.findByRole("heading", { name: "Abgeschlossen" })).toBeVisible();
    expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 3);
    expect(completeSetup).toHaveBeenCalled();
  });

  it("shows the problem with a number out of range and keeps it", async () => {
    renderPage();

    const field = await screen.findByRole("spinbutton", { name: LABEL });
    await userEvent.clear(field);
    await userEvent.type(field, "61");
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByText("Bitte geben Sie eine Zahl zwischen 1 und 60 ein"),
    ).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: LABEL })).toHaveValue(61);
    expect(screen.getByRole("spinbutton", { name: LABEL })).toBeInvalid();
    expect(completeSetup).not.toHaveBeenCalled();
  });
});

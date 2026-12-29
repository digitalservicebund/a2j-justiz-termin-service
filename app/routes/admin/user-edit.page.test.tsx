import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hasSecondFactor, resetSecondFactor } from "~/adapters/session/second-factor-store.server";
import { requireAdmin } from "~/adapters/session/session";
import { findUser, updateUser } from "~/adapters/users/users.server";

import EditUser, { action, loader } from "./user-edit";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", () => ({
  findUser: vi.fn(),
  updateUser: vi.fn(),
  UserManagementError: class UserManagementError extends Error {},
}));
vi.mock("~/adapters/session/second-factor-store.server", () => ({
  hasSecondFactor: vi.fn(),
  resetSecondFactor: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({}) }));

const admin = {
  id: "admin-1",
  name: "Admin A",
  email: "admin.a@example.com",
  roles: ["admin" as const],
};

const judge = {
  id: "u1",
  name: "Judge B",
  email: "judge.b@example.com",
  roles: ["richter" as const],
  courtCode: "F-TEST",
};

function renderAt(userId: string) {
  const Stub = createRoutesStub([
    { path: "/admin/users/:userId", Component: EditUser, loader, action },
    { path: "/admin", Component: () => <p>Administration</p> },
  ]);
  render(<Stub initialEntries={[`/admin/users/${userId}`]} />);
}

// The first render of the file also loads the code of the court field, which takes a while.
const heading = () =>
  screen.findByRole("heading", { level: 1, name: "Person bearbeiten" }, { timeout: 5_000 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin);
  vi.mocked(findUser).mockResolvedValue(judge);
});

describe("the page that edits a person", () => {
  it("shows the name, the address without changing it, the role admin and the court", async () => {
    renderAt("u1");

    expect(await heading()).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveValue("Judge B");
    const email = screen.getByRole("textbox", { name: "E‑Mail-Adresse" });
    expect(email).toHaveValue("judge.b@example.com");
    expect(email).toHaveAttribute("readonly");
    expect(email).not.toHaveAttribute("name");
    expect(screen.getByRole("checkbox", { name: "Admin" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Admin" })).toBeEnabled();
    const court = screen.getByRole("combobox", { name: "Gericht" });
    expect(court).toHaveAccessibleDescription(
      "Mit einem Gericht ist die Person Richter:in und kann Terminanfragen erstellen. Ohne Gericht braucht sie die Rolle Admin.",
    );
    expect(screen.getByText("Testgericht")).toBeVisible();
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: "Administration" })).toHaveAttribute("href", "/admin");
  });

  it("does not let administrators take the role admin from themselves", async () => {
    vi.mocked(findUser).mockResolvedValue({ ...admin, roles: ["admin"], courtCode: null });
    renderAt("admin-1");

    await heading();
    const checkbox = screen.getByRole("checkbox", { name: "Admin" });
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();
    expect(checkbox).toHaveAccessibleDescription(
      "Sie können sich die Rolle Admin nicht selbst entziehen.",
    );
  });

  it("asks in a dialog before it takes the role of a judge away", async () => {
    vi.mocked(findUser).mockResolvedValue({ ...judge, roles: ["admin", "richter"] });
    renderAt("u1");
    const user = userEvent.setup();

    await heading();
    await user.click(screen.getByRole("button", { name: "Eingabe löschen" }));
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    const dialog = await screen.findByRole("dialog", { name: "Rolle Richter:in entfernen?" });
    expect(
      within(dialog).getByText(
        "judge.b@example.com ist dann keine Richterin oder kein Richter mehr. Die Terminanfragen der Person bleiben bestehen, sind aber nicht mehr sichtbar.",
      ),
    ).toBeVisible();
    expect(updateUser).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Rolle entfernen" }));
    await vi.waitFor(() =>
      expect(updateUser).toHaveBeenCalledWith({}, "admin-1", {
        id: "u1",
        name: "Judge B",
        admin: true,
        courtCode: null,
      }),
    );
    expect(await screen.findByText("Administration")).toBeVisible();
  });

  it("shows under the court field that a person needs a court or the role admin", async () => {
    renderAt("u1");
    const user = userEvent.setup();

    await heading();
    await user.click(screen.getByRole("button", { name: "Eingabe löschen" }));
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(
      await screen.findByText("Wählen Sie ein Gericht aus oder machen Sie die Person zum Admin"),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe("the second factor on the page of another administrator", () => {
  const otherAdmin = { ...judge, id: "u2", roles: ["admin" as const], courtCode: null };

  it("resets a factor that is set up", async () => {
    vi.mocked(findUser).mockResolvedValue(otherAdmin);
    vi.mocked(hasSecondFactor).mockResolvedValue(true);
    renderAt("u2");
    const user = userEvent.setup();

    await heading();
    const section = screen.getByRole("region", { name: "Zweiter Faktor" });
    expect(within(section).getByText(/^Eingerichtet\./)).toBeVisible();
    vi.mocked(hasSecondFactor).mockResolvedValue(false);
    await user.click(within(section).getByRole("button", { name: "Zweiten Faktor zurücksetzen" }));

    expect(await within(section).findByText(/^Noch nicht eingerichtet\./)).toBeVisible();
    expect(resetSecondFactor).toHaveBeenCalledWith({}, "admin-1", "u2", "admin");
  });

  it("offers no reset before the factor is set up", async () => {
    vi.mocked(findUser).mockResolvedValue(otherAdmin);
    vi.mocked(hasSecondFactor).mockResolvedValue(false);
    renderAt("u2");

    await heading();
    const section = screen.getByRole("region", { name: "Zweiter Faktor" });
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
  });

  it("does not show it for judges", async () => {
    renderAt("u1");
    await heading();
    expect(screen.queryByRole("region", { name: "Zweiter Faktor" })).not.toBeInTheDocument();
  });
});

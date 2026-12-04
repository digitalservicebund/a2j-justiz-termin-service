import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdmin } from "~/adapters/session/session";
import {
  getAllowedDomain,
  listAllowedDomains,
  signupCourtOf,
} from "~/adapters/users/allowed-domains.server";
import { getUser, listUsers } from "~/adapters/users/users.server";

import EditDomain, { loader as editDomainLoader } from "./domain-edit";
import AdminDomains, { loader as domainsLoader } from "./domains";
import EditUser, { loader as editUserLoader } from "./user-edit";
import NewUser, { action as newUserAction, loader as newUserLoader } from "./user-new";
import AdminUsers, { loader as usersLoader } from "./users";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", () => ({
  listUsers: vi.fn(),
  getUser: vi.fn(),
  insertUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  UserManagementError: class UserManagementError extends Error {},
}));
vi.mock("~/adapters/users/allowed-domains.server", () => ({
  AllowedDomainError: class AllowedDomainError extends Error {},
  listAllowedDomains: vi.fn(),
  getAllowedDomain: vi.fn(),
  setAllowedDomainCourt: vi.fn(),
  deleteAllowedDomain: vi.fn(),
  signupCourtOf: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({}) }));

const admin = {
  id: "admin-1",
  name: "Admin A",
  email: "admin.a@example.com",
  roles: ["admin" as const],
};

function renderAt(entry: string) {
  const Stub = createRoutesStub([
    { path: "/admin/users", Component: AdminUsers, loader: usersLoader },
    {
      path: "/admin/users/neu",
      Component: NewUser,
      loader: newUserLoader,
      action: newUserAction,
    },
    { path: "/admin/users/:userId", Component: EditUser, loader: editUserLoader },
    { path: "/admin/domains", Component: AdminDomains, loader: domainsLoader },
    { path: "/admin/domains/:domain", Component: EditDomain, loader: editDomainLoader },
  ]);
  render(<Stub initialEntries={[entry]} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin);
  vi.mocked(signupCourtOf).mockResolvedValue(null);
});

describe("user list", () => {
  beforeEach(() => {
    vi.mocked(listUsers).mockResolvedValue([
      { ...admin, courtCode: null },
      {
        id: "u1",
        name: "Judge B",
        email: "judge.b@example.com",
        roles: ["richter"],
        courtCode: "B2402",
      },
      {
        id: "u2",
        name: "Judge C",
        email: "judge.c@example.com",
        roles: ["richter"],
        courtCode: null,
      },
    ]);
  });

  it("shows each user's court and flags judges without one", async () => {
    renderAt("/admin/users");

    const table = await screen.findByRole("table", { name: "Benutzer" });
    const [, own, withCourt, withoutCourt] = within(table).getAllByRole("row");
    expect(own).toHaveTextContent("admin.a@example.com (Sie)");
    expect(own).not.toHaveTextContent("Gericht fehlt");
    expect(withCourt).toHaveTextContent("Amtsgericht Biberach an der Riß");
    expect(withoutCourt).toHaveTextContent("Gericht fehlt");
  });

  it("links each user to their page and offers to add a person", async () => {
    renderAt("/admin/users");

    expect(
      await screen.findByRole("link", { name: "judge.b@example.com bearbeiten" }),
    ).toHaveAttribute("href", "/admin/users/u1");
    expect(screen.getByRole("link", { name: "Person hinzufügen" })).toHaveAttribute(
      "href",
      "/admin/users/neu",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says that a change was saved", async () => {
    renderAt("/admin/users?gespeichert");

    expect(await screen.findByRole("alert")).toHaveTextContent("Gespeichert");
  });
});

describe("adding a person", () => {
  it("has the fields of a person with the court, and the role richter checked", async () => {
    renderAt("/admin/users/neu");

    // The first render of the file also loads the code of the court field, which takes a while.
    expect(
      await screen.findByRole(
        "heading",
        { level: 1, name: "Person hinzufügen" },
        { timeout: 5_000 },
      ),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Richter" })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue("");
  });

  it("shows the court of the domain picked for the admin to confirm", async () => {
    vi.mocked(signupCourtOf).mockResolvedValue("B2402");
    renderAt("/admin/users/neu");
    const typist = userEvent.setup();

    await typist.type(await screen.findByRole("textbox", { name: "Name" }), "Judge D");
    await typist.type(
      screen.getByRole("textbox", { name: "E‑Mail-Adresse" }),
      "judge.d@court-x.example.com",
    );
    await typist.click(screen.getByRole("button", { name: "Speichern" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Gericht der Domain vorausgewählt");
    expect(alert).toHaveTextContent("court-x.example.com");
    // Once JavaScript runs, the court is a searchable list that shows the name and submits the code.
    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue(
        "Amtsgericht Biberach an der Riß",
      ),
    );
    expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue(
      "Amtsgericht Biberach an der Riß",
    );
    expect(document.querySelector('input[name="courtCode"]')).toHaveValue("B2402");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Judge D");
  });

  it("names the missing court at the field", async () => {
    renderAt("/admin/users/neu");
    const typist = userEvent.setup();

    await typist.type(await screen.findByRole("textbox", { name: "Name" }), "Judge D");
    await typist.type(
      screen.getByRole("textbox", { name: "E‑Mail-Adresse" }),
      "judge.d@example.com",
    );
    await typist.click(screen.getByRole("button", { name: "Speichern" }));

    await screen.findByText("Wählen Sie ein Gericht aus.");
    expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveAccessibleDescription(
      expect.stringContaining("Wählen Sie ein Gericht aus."),
    );
  });
});

describe("editing a person", () => {
  it("shows the person's court and offers to delete them", async () => {
    vi.mocked(getUser).mockResolvedValue({
      id: "u1",
      name: "Judge B",
      email: "judge.b@example.com",
      roles: ["richter"],
      courtCode: "B2402",
    });
    renderAt("/admin/users/u1");

    expect(await screen.findByText("judge.b@example.com")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Judge B");
    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue(
        "Amtsgericht Biberach an der Riß",
      ),
    );
    expect(document.querySelector('input[name="courtCode"]')).toHaveValue("B2402");
    expect(screen.queryByRole("textbox", { name: "E‑Mail-Adresse" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Benutzer löschen" })).toBeVisible();
  });

  it("keeps the admin from taking away their own rights or deleting themselves", async () => {
    vi.mocked(getUser).mockResolvedValue({ ...admin, courtCode: null });
    renderAt("/admin/users/admin-1");

    expect(await screen.findByRole("checkbox", { name: "Administratorrechte" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Benutzer löschen" })).not.toBeInTheDocument();
  });
});

describe("domains", () => {
  it("shows each domain's court and flags domains without one", async () => {
    vi.mocked(listAllowedDomains).mockResolvedValue([
      { domain: "example.com", courtCode: "B2402" },
      { domain: "court-x.example.com", courtCode: null },
    ]);
    renderAt("/admin/domains");

    const table = await screen.findByRole("table", { name: "Freigegebene Domains" });
    const [, withCourt, withoutCourt] = within(table).getAllByRole("row");
    expect(withCourt).toHaveTextContent("Amtsgericht Biberach an der Riß");
    expect(withoutCourt).toHaveTextContent("Gericht fehlt");
    expect(
      screen.getByRole("link", { name: "Gericht von court-x.example.com ändern" }),
    ).toHaveAttribute("href", "/admin/domains/court-x.example.com");
    expect(screen.getByRole("button", { name: "example.com entfernen" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Domain hinzufügen" })).toHaveAttribute(
      "href",
      "/admin/domains/neu",
    );
  });

  it("warns that nobody can sign up through a domain without a court", async () => {
    vi.mocked(getAllowedDomain).mockResolvedValue({
      domain: "court-x.example.com",
      courtCode: null,
    });
    renderAt("/admin/domains/court-x.example.com");

    expect(await screen.findByRole("alert")).toHaveTextContent("Gericht fehlt");
    expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue("");
  });

  it("shows the court a domain has", async () => {
    vi.mocked(getAllowedDomain).mockResolvedValue({ domain: "example.com", courtCode: "B2402" });
    renderAt("/admin/domains/example.com");

    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue(
        "Amtsgericht Biberach an der Riß",
      ),
    );
    expect(document.querySelector('input[name="courtCode"]')).toHaveValue("B2402");
  });
});

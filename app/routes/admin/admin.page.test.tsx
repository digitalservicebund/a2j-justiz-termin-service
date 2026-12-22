import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdmin } from "~/adapters/session/session";
import { listAllowedDomains } from "~/adapters/users/allowed-domains.server";
import { listUsers } from "~/adapters/users/users.server";

import Admin, { loader as adminLoader } from "./admin";
import NewDomain, { action as newDomainAction, loader as newDomainLoader } from "./domain-new";
import NewUser, { action as newUserAction, loader as newUserLoader } from "./user-new";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", () => ({
  listUsers: vi.fn(),
  insertUser: vi.fn(),
  deleteUser: vi.fn(),
  UserManagementError: class UserManagementError extends Error {},
  DuplicateEmailError: class DuplicateEmailError extends Error {},
}));
vi.mock("~/adapters/users/allowed-domains.server", () => ({
  listAllowedDomains: vi.fn(),
  insertAllowedDomain: vi.fn(),
  deleteAllowedDomain: vi.fn(),
  AllowedDomainError: class AllowedDomainError extends Error {},
  DuplicateDomainError: class DuplicateDomainError extends Error {},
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
    { path: "/admin", Component: Admin, loader: adminLoader },
    {
      path: "/admin/users/neu/:kind",
      Component: NewUser,
      loader: newUserLoader,
      action: newUserAction,
    },
    {
      path: "/admin/domains/neu",
      Component: NewDomain,
      loader: newDomainLoader,
      action: newDomainAction,
    },
  ]);
  render(<Stub initialEntries={[entry]} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin);
  vi.mocked(listUsers).mockResolvedValue([
    { ...admin, courtCode: null },
    {
      id: "u1",
      name: "",
      email: "judge.b@court-x.example.com",
      roles: ["richter"],
      courtCode: "B2402",
    },
    {
      id: "u2",
      name: "Admin C",
      email: "admin.c@example.com",
      roles: ["admin", "richter"],
      courtCode: "F-TEST",
    },
  ]);
  vi.mocked(listAllowedDomains).mockResolvedValue([
    { domain: "court-x.example.com", courtCode: "B2402" },
  ]);
});

// The texts of a row's cells, without the actions.
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .slice(0, 4)
    .map((cell) => cell.textContent);

// A <search> landmark, by its name. Testing Library's aria-query does not give <search> its role
// yet, so it is found by its label and checked to be the element.
async function findSearch(name: string) {
  const landmark = await screen.findByLabelText(name, { selector: "search" });
  expect(landmark.tagName).toBe("SEARCH");
  return landmark;
}

describe("the administration page", () => {
  it("has a hidden page heading and the sections Personen and Domains", async () => {
    renderAt("/admin");

    expect(await screen.findByRole("heading", { level: 1, name: "Administration" })).toHaveClass(
      "kern-sr-only",
    );
    expect(screen.getByRole("region", { name: "Personen" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Domains" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Administration" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists the people with name, address, roles and court, an edit icon, and a trash icon but on the own row", async () => {
    renderAt("/admin");

    const table = await screen.findByRole("table", { name: "Personen" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Name", "E‑Mail-Adresse", "Rolle", "Gericht", "Aktionen"]);
    // Admins first: the own account, who is no judge, then the admin who is a judge too.
    const [, own, both, judge] = within(table).getAllByRole("row");
    expect(cells(own!)).toEqual(["Admin A (Sie)", "admin.a@example.com", "Admin", "–"]);
    expect(cells(both!)).toEqual([
      "Admin C",
      "admin.c@example.com",
      "Admin, Richter:in",
      "Testgericht",
    ]);
    expect(cells(judge!)).toEqual([
      "–",
      "judge.b@court-x.example.com",
      "Richter:in",
      "Amtsgericht Biberach an der Riß",
    ]);
    // The last cell holds the edit icon and the trash icon, with its closed dialog.
    expect(
      within(judge!).getByRole("link", { name: "judge.b@court-x.example.com bearbeiten" }),
    ).toHaveAttribute("href", "/admin/users/u1");
    expect(
      within(judge!).getByRole("button", { name: "judge.b@court-x.example.com entfernen" }),
    ).toHaveAttribute("aria-haspopup", "dialog");
    // The own account can be edited, but not deleted.
    expect(
      within(own!).getByRole("link", { name: "admin.a@example.com bearbeiten" }),
    ).toHaveAttribute("href", "/admin/users/admin-1");
    expect(within(own!).queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets an address wrap only after its @ and its dots", async () => {
    renderAt("/admin");

    const cell = await screen.findByRole("cell", { name: "judge.b@court-x.example.com" });
    expect(cell.querySelectorAll("wbr")).toHaveLength(4);
  });

  it("offers to add a judge, an administrator and a domain", async () => {
    renderAt("/admin");

    expect(await screen.findByRole("link", { name: "Richter:in hinzufügen" })).toHaveAttribute(
      "href",
      "/admin/users/neu/richter",
    );
    expect(screen.getByRole("link", { name: "Admin hinzufügen" })).toHaveAttribute(
      "href",
      "/admin/users/neu/admin",
    );
    expect(screen.getByRole("link", { name: "Domain hinzufügen" })).toHaveAttribute(
      "href",
      "/admin/domains/neu",
    );
  });

  it("sorts and filters each table with a form that keeps the choice of the other", async () => {
    renderAt("/admin?sortierung=name-z-a&rolle=admin&gericht=testgericht&domain-sortierung=z-a");

    const people = await findSearch("Personen sortieren und filtern");
    expect(people.querySelector("form")).toHaveAttribute("method", "get");
    expect(within(people).getByRole("combobox", { name: "Sortieren" })).toHaveValue("name-z-a");
    expect(within(people).getByRole("combobox", { name: "Rolle" })).toHaveValue("admin");
    expect(within(people).getByRole("combobox", { name: "Gericht" })).toHaveValue("testgericht");
    // The selects apply as soon as one changes.
    expect(within(people).queryByRole("button")).not.toBeInTheDocument();
    expect(
      within(within(people).getByRole("combobox", { name: "Sortieren" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Rolle: Admin zuerst",
      "Rolle: Richter:in zuerst",
      "Gericht: Von A nach Z",
      "Gericht: Von Z nach A",
      "Name: Von A nach Z",
      "Name: Von Z nach A",
      "E‑Mail: Von A nach Z",
      "E‑Mail: Von Z nach A",
    ]);
    // The filters come first, sorting is used less.
    expect(
      within(people)
        .getAllByRole("combobox")
        .map((select) => select.getAttribute("name")),
    ).toEqual(["rolle", "gericht", "sortierung"]);
    expect(
      within(within(people).getByRole("combobox", { name: "Rolle" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Alle Rollen", "Nur Admin", "Nur Richter:in"]);
    expect(
      within(within(people).getByRole("combobox", { name: "Gericht" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Alle Gerichte", "Nur echte Gerichte", "Nur Testgericht"]);
    expect(people.querySelector("input[type=hidden]")).toHaveAttribute("value", "z-a");

    const domains = await findSearch("Domains sortieren");
    expect(within(domains).getByRole("combobox", { name: "Sortieren" })).toHaveValue("z-a");
    expect(
      within(within(domains).getByRole("combobox", { name: "Sortieren" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Domain: Von A nach Z",
      "Domain: Von Z nach A",
      "Gericht: Von A nach Z",
      "Gericht: Von Z nach A",
    ]);
    expect(
      [...domains.querySelectorAll("input[type=hidden]")].map((input) =>
        input.getAttribute("value"),
      ),
    ).toEqual(["name-z-a", "admin", "testgericht"]);
  });

  it("applies a select as soon as it changes, keeping the other choices", async () => {
    renderAt("/admin?domain-sortierung=z-a");
    const user = userEvent.setup();

    const people = await findSearch("Personen sortieren und filtern");
    await user.selectOptions(within(people).getByRole("combobox", { name: "Rolle" }), "richter");

    await vi.waitFor(() =>
      expect(vi.mocked(requireAdmin).mock.calls.at(-1)![0].url).toMatch(
        /\/admin\?domain-sortierung=z-a&rolle=richter&gericht=alle&sortierung=admin-zuerst$/,
      ),
    );
    await vi.waitFor(() =>
      expect(screen.queryByRole("cell", { name: /Admin A/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("cell", { name: "judge.b@court-x.example.com" })).toBeVisible();
  });

  it("keeps the filter and says so instead of an empty table when no person matches", async () => {
    vi.mocked(listUsers).mockResolvedValue([{ ...admin, courtCode: null }]);
    renderAt("/admin?rolle=richter");

    expect(await screen.findByText("Keine Person für diese Auswahl gefunden.")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Personen" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Rolle" })).toBeInTheDocument();
  });

  it("says there is no one, without filter, sorting or table", async () => {
    vi.mocked(listUsers).mockResolvedValue([]);
    renderAt("/admin");

    expect(await screen.findByRole("link", { name: "Richter:in hinzufügen" })).toBeVisible();
    expect(screen.queryByRole("table", { name: "Personen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Rolle" })).not.toBeInTheDocument();
    expect(screen.getByText("Sie haben keine Personen hinzugefügt.")).toBeVisible();
  });

  it("says there are no domains, without sorting or table", async () => {
    vi.mocked(listAllowedDomains).mockResolvedValue([]);
    renderAt("/admin");

    expect(await screen.findByRole("link", { name: "Domain hinzufügen" })).toBeVisible();
    expect(screen.queryByRole("table", { name: "Domains" })).not.toBeInTheDocument();
    expect(screen.queryByRole("search", { name: "Domains sortieren" })).not.toBeInTheDocument();
    expect(screen.getByText("Sie haben keine Domains hinzugefügt.")).toBeVisible();
  });

  it("lists the domains with their courts and a trash icon each", async () => {
    renderAt("/admin");

    const table = await screen.findByRole("table", { name: "Domains" });
    const [, row] = within(table).getAllByRole("row");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Domain", "Rolle", "Gericht", "Aktionen"]);
    expect(
      within(row!)
        .getAllByRole("cell")
        .slice(0, 3)
        .map((cell) => cell.textContent),
    ).toEqual(["court-x.example.com", "Richter:in", "Amtsgericht Biberach an der Riß"]);
    expect(
      within(row!).getByRole("button", { name: "court-x.example.com entfernen" }),
    ).toHaveAttribute("aria-haspopup", "dialog");
  });
});

describe("adding a person", () => {
  it("asks a judge's name, address and court", async () => {
    renderAt("/admin/users/neu/richter");

    // The first render of the file also loads the code of the court field, which takes a while.
    expect(
      await screen.findByRole(
        "heading",
        { level: 1, name: "Geben Sie die Daten der Person an" },
        { timeout: 5_000 },
      ),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue("");
    expect(screen.getByRole("link", { name: "Administration" })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute("href", "/admin");
  });

  it("asks an administrator's name and address, and a court only if they are a judge too", async () => {
    renderAt("/admin/users/neu/admin");

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Geben Sie die Daten der Administrationsperson an",
      }),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "E‑Mail-Adresse" })).toBeVisible();
    const court = screen.getByRole("combobox", { name: "Gericht - Optional" });
    expect(court).toHaveValue("");
    expect(court).toHaveAccessibleDescription(
      "Mit einem Gericht ist die Person auch Richter:in und kann Terminanfragen erstellen.",
    );
  });
});

describe("adding a domain", () => {
  it("asks the domain with an example and the court, which starts empty", async () => {
    renderAt("/admin/domains/neu");

    expect(
      await screen.findByRole(
        "heading",
        { level: 1, name: "Wie lautet die Domain?" },
        { timeout: 5_000 },
      ),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Domain" })).toHaveAccessibleDescription(
      "Beispiel: digitalservice.bund.de",
    );
    expect(screen.getByRole("combobox", { name: "Gericht" })).toHaveValue("");
  });
});

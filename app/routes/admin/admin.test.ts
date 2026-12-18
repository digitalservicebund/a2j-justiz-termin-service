// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireAdmin } from "~/adapters/session/session";
import {
  AllowedDomainError,
  deleteAllowedDomain,
  listAllowedDomains,
} from "~/adapters/users/allowed-domains.server";
import { deleteUser, listUsers, UserManagementError } from "~/adapters/users/users.server";

import { action, loader } from "./admin";
import { action as toAdmin, loader as toAdminLoader } from "./to-admin";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", () => ({
  listUsers: vi.fn(),
  deleteUser: vi.fn(),
  UserManagementError: class UserManagementError extends Error {},
}));
vi.mock("~/adapters/users/allowed-domains.server", () => ({
  listAllowedDomains: vi.fn(),
  deleteAllowedDomain: vi.fn(),
  AllowedDomainError: class AllowedDomainError extends Error {},
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };

const users = [
  // An administrator who is no judge has no court.
  {
    id: "admin-1",
    name: "Admin A",
    email: "admin.a@example.com",
    roles: ["admin"],
    courtCode: null,
  },
  {
    id: "u1",
    name: "",
    email: "judge.b@court-x.example.com",
    roles: ["richter"],
    courtCode: "B2402",
  },
  { id: "u2", name: "Judge C", email: "c@example.com", roles: ["richter"], courtCode: "F-TEST" },
  {
    id: "u3",
    name: "Admin D",
    email: "d@example.com",
    roles: ["admin", "richter"],
    courtCode: "F-TEST",
  },
] as const;

async function get(query = "") {
  const outcome = await callLoader(loader, {
    request: new Request(`http://localhost/admin${query}`),
  });
  if (outcome.thrown || !outcome.data) throw new Error(`the page answered ${outcome.status}`);
  return outcome.data;
}

function post(fields: Record<string, string>, query = "") {
  return callAction(action, {
    request: new Request(`http://localhost/admin${query}`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
  });
}

const idsFor = async (query: string) => (await get(query)).users.map(({ id }) => id);
const domains = async (sort: string) =>
  (await get(`?domain-sortierung=${sort}`)).domains.map(({ domain }) => domain);
const ids = async (sort: string) => (await get(`?sortierung=${sort}`)).users.map(({ id }) => id);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin as never);
  vi.mocked(listUsers).mockResolvedValue(
    users.map((user) => ({ ...user, roles: [...user.roles] })),
  );
  vi.mocked(listAllowedDomains).mockResolvedValue([
    { domain: "court-x.example.com", courtCode: "B2402" },
    { domain: "example.com", courtCode: "F-TEST" },
  ]);
});

describe("the administration page", () => {
  it("lists the people with all their roles and the names of their courts, admins first", async () => {
    const page = await get();
    expect(page.options).toEqual({
      userSort: "admin-zuerst",
      role: "alle",
      court: "alle",
      domainSort: "a-z",
    });
    expect(page.users).toEqual([
      {
        id: "admin-1",
        name: "Admin A",
        email: "admin.a@example.com",
        roles: ["admin"],
        court: null,
      },
      {
        id: "u3",
        name: "Admin D",
        email: "d@example.com",
        roles: ["admin", "richter"],
        court: "Testgericht",
      },
      {
        id: "u2",
        name: "Judge C",
        email: "c@example.com",
        roles: ["richter"],
        court: "Testgericht",
      },
      {
        id: "u1",
        name: "",
        email: "judge.b@court-x.example.com",
        roles: ["richter"],
        court: "Amtsgericht Biberach an der Riß",
      },
    ]);
    expect(page.domains).toEqual([
      { domain: "court-x.example.com", court: "Amtsgericht Biberach an der Riß" },
      { domain: "example.com", court: "Testgericht" },
    ]);
  });

  it("sorts and filters as the query says", async () => {
    // Someone with both roles is a judge too.
    const page = await get("?sortierung=e-mail-z-a&rolle=richter&domain-sortierung=z-a");
    expect(page.users.map(({ id }) => id)).toEqual(["u1", "u3", "u2"]);
    expect(page.domains.map(({ domain }) => domain)).toEqual([
      "example.com",
      "court-x.example.com",
    ]);
  });

  it("sorts the domains by court, with the domains at the same court by name and those without a court last", async () => {
    vi.mocked(listAllowedDomains).mockResolvedValue([
      { domain: "zz.example.com", courtCode: "F-TEST" },
      { domain: "none.example.com", courtCode: null },
      { domain: "court-x.example.com", courtCode: "B2402" },
      { domain: "example.com", courtCode: "F-TEST" },
    ]);

    expect(await domains("gericht-a-z")).toEqual([
      "court-x.example.com",
      "example.com",
      "zz.example.com",
      "none.example.com",
    ]);
    expect(await domains("gericht-z-a")).toEqual([
      "example.com",
      "zz.example.com",
      "court-x.example.com",
      "none.example.com",
    ]);
  });

  it("falls back to the defaults for unknown values", async () => {
    expect((await get("?sortierung=x&rolle=y&gericht=z&domain-sortierung=z")).options).toEqual({
      userSort: "admin-zuerst",
      role: "alle",
      court: "alle",
      domainSort: "a-z",
    });
  });

  it("sorts by role, court, name or address, with the people without a name or a court last", async () => {
    expect(await ids("admin-zuerst")).toEqual(["admin-1", "u3", "u2", "u1"]);
    expect(await ids("richter-zuerst")).toEqual(["u2", "u3", "u1", "admin-1"]);
    expect(await ids("name-a-z")).toEqual(["admin-1", "u3", "u2", "u1"]);
    expect(await ids("name-z-a")).toEqual(["u2", "u3", "admin-1", "u1"]);
    expect(await ids("e-mail-a-z")).toEqual(["admin-1", "u2", "u3", "u1"]);
    expect(await ids("e-mail-z-a")).toEqual(["u1", "u3", "u2", "admin-1"]);
    expect(await ids("gericht-a-z")).toEqual(["u1", "u2", "u3", "admin-1"]);
    expect(await ids("gericht-z-a")).toEqual(["u2", "u3", "u1", "admin-1"]);
  });

  it("shows only the people at a real court, or only those at Testgericht", async () => {
    expect(await idsFor("?gericht=echte")).toEqual(["u1"]);
    expect(await idsFor("?gericht=testgericht")).toEqual(["u3", "u2"]);
    expect(await idsFor("?gericht=echte&rolle=admin")).toEqual([]);
  });

  it("deletes a person at once and shows the page again with the same choice", async () => {
    // Behind the base path the request URL has it, which the redirect must not repeat.
    const outcome = await callAction(action, {
      request: new Request("http://localhost/verhandlungstermin-finder/admin?rolle=richter", {
        method: "POST",
        body: new URLSearchParams({ intent: "delete-user", userId: "u1" }),
      }),
    });
    expect(deleteUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", "u1");
    expect(outcome).toMatchObject({ status: 302, location: "/admin?rolle=richter" });
  });

  it("deletes a domain at once", async () => {
    const outcome = await post({ intent: "delete-domain", domain: "Example.com" });
    expect(deleteAllowedDomain).toHaveBeenCalledWith({ name: "db" }, "admin-1", "example.com");
    expect(outcome).toMatchObject({ status: 302, location: "/admin" });
  });

  it("shows the page again when someone else deleted the entry first", async () => {
    vi.mocked(deleteUser).mockRejectedValue(new UserManagementError("Benutzer nicht gefunden."));
    vi.mocked(deleteAllowedDomain).mockRejectedValue(
      new AllowedDomainError("Domain nicht gefunden."),
    );
    expect(await post({ intent: "delete-user", userId: "u9" })).toMatchObject({ status: 302 });
    expect(await post({ intent: "delete-domain", domain: "gone.example.com" })).toMatchObject({
      status: 302,
    });
  });

  it("rejects what no button sends: the own account, a missing id, an invalid domain", async () => {
    for (const fields of <Array<Record<string, string>>>[
      { intent: "delete-user", userId: "admin-1" },
      { intent: "delete-user" },
      { intent: "delete-domain", domain: "person@example.com" },
      { intent: "something-else" },
    ]) {
      expect(await post(fields)).toMatchObject({ thrown: true, status: 400 });
    }
    expect(deleteUser).not.toHaveBeenCalled();
    expect(deleteAllowedDomain).not.toHaveBeenCalled();
  });
});

describe("the former pages of the administration", () => {
  it("lead to the administration page", async () => {
    expect(await callLoader(toAdminLoader, undefined as never)).toMatchObject({
      status: 302,
      location: "/admin",
    });
    expect(await callAction(toAdmin, undefined as never)).toMatchObject({
      status: 302,
      location: "/admin",
    });
  });
});

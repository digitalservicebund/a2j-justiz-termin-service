// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { hasSecondFactor, resetSecondFactor } from "~/adapters/session/second-factor-store.server";
import { requireAdmin } from "~/adapters/session/session";
import { findUser, updateUser, UserManagementError } from "~/adapters/users/users.server";

import { action, loader, RESET_SECOND_FACTOR_FIELD } from "./user-edit";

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
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };

const judge = {
  id: "u1",
  name: "Judge B",
  email: "judge.b@example.com",
  roles: ["richter"],
  courtCode: "B2402",
};

const load = (userId: string) =>
  callLoader(loader, {
    request: new Request(`http://localhost/admin/users/${userId}`),
    params: { userId },
  });

function submit(userId: string, fields: Record<string, string>) {
  return callAction(action, {
    request: new Request(`http://localhost/admin/users/${userId}`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { userId },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin as never);
  vi.mocked(findUser).mockResolvedValue(judge as never);
});

describe("the page that edits a person", () => {
  it("shows the person's name, address, role admin and court, with the courts to pick from", async () => {
    const outcome = await load("u1");
    expect(findUser).toHaveBeenCalledWith({ name: "db" }, "u1");
    expect(outcome.data).toMatchObject({
      values: { name: "Judge B", email: "judge.b@example.com", courtCode: "B2402", admin: false },
      self: false,
      groups: expect.arrayContaining([
        { label: "Test", courts: [{ code: "F-TEST", name: "Testgericht" }] },
      ]),
    });
  });

  it("shows an administrator without a court with an empty court field", async () => {
    vi.mocked(findUser).mockResolvedValue({
      ...admin,
      roles: ["admin"],
      courtCode: null,
    } as never);
    expect((await load("admin-1")).data).toMatchObject({
      values: { courtCode: "", admin: true },
      self: true,
    });
  });

  it("goes back to the administration for someone who was deleted in the meantime", async () => {
    vi.mocked(findUser).mockResolvedValue(undefined);
    expect(await load("gone")).toMatchObject({ thrown: true, status: 302, location: "/admin" });
    expect(await submit("gone", { name: "A" })).toMatchObject({
      thrown: true,
      status: 302,
      location: "/admin",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe("saving a person", () => {
  it("changes the name and the court and returns to the administration", async () => {
    const outcome = await submit("u1", { name: " Judge C ", courtCode: "F-TEST" });
    expect(updateUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      id: "u1",
      name: "Judge C",
      admin: false,
      courtCode: "F-TEST",
    });
    expect(outcome).toMatchObject({ status: 302, location: "/admin" });
  });

  it("makes a judge an administrator as well", async () => {
    await submit("u1", { name: "Judge B", admin: "on", courtCode: "B2402" });
    expect(updateUser).toHaveBeenCalledWith(
      { name: "db" },
      "admin-1",
      expect.objectContaining({ admin: true, courtCode: "B2402" }),
    );
  });

  it("asks for a court or the role admin when the person would have no role", async () => {
    const outcome = await submit("u1", { name: "Judge B", courtCode: "" });
    expect(outcome).toMatchObject({
      status: 400,
      data: {
        values: { name: "Judge B", email: "judge.b@example.com", courtCode: "", admin: false },
        errors: { court: "Wählen Sie ein Gericht aus oder machen Sie die Person zum Admin" },
      },
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("rejects a court that is not in the list and a name that is too long", async () => {
    const outcome = await submit("u1", { name: "J".repeat(201), courtCode: "Q0000" });
    expect(outcome).toMatchObject({
      status: 400,
      data: {
        errors: {
          name: "Geben Sie einen Namen mit höchstens 200 Zeichen an",
          court: "Wählen Sie ein Gericht aus der Liste aus",
        },
      },
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("asks before it takes the role of a judge away, and takes it once confirmed", async () => {
    const asked = await submit("u1", { name: "Judge B", admin: "on", courtCode: "" });
    expect(asked).toMatchObject({
      status: 200,
      data: { values: { courtCode: "", admin: true }, confirmRemoveJudge: expect.any(String) },
    });
    expect(updateUser).not.toHaveBeenCalled();

    const confirmed = await submit("u1", {
      name: "Judge B",
      admin: "on",
      courtCode: "",
      "rolle-entfernen": "ja",
    });
    expect(updateUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      id: "u1",
      name: "Judge B",
      admin: true,
      courtCode: null,
    });
    expect(confirmed).toMatchObject({ status: 302, location: "/admin" });
  });

  it("does not ask when the person had no court to lose", async () => {
    vi.mocked(findUser).mockResolvedValue({ ...judge, roles: ["admin"], courtCode: null } as never);
    await submit("u1", { name: "Judge B", admin: "on", courtCode: "" });
    expect(updateUser).toHaveBeenCalled();
  });

  it("keeps the role admin of the signed-in administrator, whose checkbox sends nothing", async () => {
    vi.mocked(findUser).mockResolvedValue({ ...admin, courtCode: null } as never);
    await submit("admin-1", { name: "Admin A", courtCode: "F-TEST" });
    expect(updateUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      id: "admin-1",
      name: "Admin A",
      admin: true,
      courtCode: "F-TEST",
    });
  });

  it("shows what the database refuses under the court field", async () => {
    vi.mocked(updateUser).mockRejectedValue(new UserManagementError("Benutzer nicht gefunden."));
    const outcome = await submit("u1", { name: "Judge B", courtCode: "B2402" });
    expect(outcome).toMatchObject({
      status: 400,
      data: { errors: { court: "Benutzer nicht gefunden." } },
    });
  });
});

describe("the second factor of another administrator", () => {
  const otherAdmin = { ...judge, id: "u2", roles: ["admin"], courtCode: null };

  it("says whether another administrator has set it up", async () => {
    vi.mocked(findUser).mockResolvedValue(otherAdmin as never);
    vi.mocked(hasSecondFactor).mockResolvedValue(true);
    expect((await load("u2")).data).toMatchObject({ secondFactor: { enrolled: true } });
    expect(hasSecondFactor).toHaveBeenCalledWith({ name: "db" }, "u2");
  });

  it("shows nothing about it for judges and for the own account", async () => {
    expect((await load("u1")).data).toMatchObject({ secondFactor: null });
    vi.mocked(findUser).mockResolvedValue({ ...otherAdmin, id: "admin-1" } as never);
    expect((await load("admin-1")).data).toMatchObject({ secondFactor: null });
    expect(hasSecondFactor).not.toHaveBeenCalled();
  });

  it("resets it and comes back to the person, without saving the form", async () => {
    vi.mocked(findUser).mockResolvedValue(otherAdmin as never);
    const outcome = await submit("u2", { [RESET_SECOND_FACTOR_FIELD]: "ja" });
    expect(resetSecondFactor).toHaveBeenCalledWith({ name: "db" }, "admin-1", "u2", "admin");
    expect(outcome).toMatchObject({ status: 302, location: "/admin/users/u2" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("refuses to reset the own factor or that of someone who is no administrator", async () => {
    vi.mocked(findUser).mockResolvedValue({ ...otherAdmin, id: "admin-1" } as never);
    expect(await submit("admin-1", { [RESET_SECOND_FACTOR_FIELD]: "ja" })).toMatchObject({
      status: 400,
    });
    vi.mocked(findUser).mockResolvedValue(judge as never);
    expect(await submit("u1", { [RESET_SECOND_FACTOR_FIELD]: "ja" })).toMatchObject({
      status: 400,
    });
    expect(resetSecondFactor).not.toHaveBeenCalled();
  });
});

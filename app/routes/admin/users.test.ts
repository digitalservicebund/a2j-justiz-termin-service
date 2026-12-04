// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireAdmin } from "~/adapters/session/session";
import { signupCourtOf } from "~/adapters/users/allowed-domains.server";
import {
  deleteUser,
  getUser,
  insertUser,
  listUsers,
  updateUser,
  UserManagementError,
} from "~/adapters/users/users.server";

import { action as editAction, loader as editLoader } from "./user-edit";
import { action as newAction } from "./user-new";
import { loader as listLoader } from "./users";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", () => ({
  listUsers: vi.fn(),
  getUser: vi.fn(),
  insertUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  UserManagementError: class UserManagementError extends Error {},
}));
vi.mock("~/adapters/users/allowed-domains.server", () => ({ signupCourtOf: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };

function post(url: string, fields: Array<[string, string]>) {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

function form(overrides: Record<string, string> = {}): Array<[string, string]> {
  const values = {
    name: "Judge A",
    email: "Judge.A@Example.com",
    courtCode: "B2402",
    ...overrides,
  };
  return [...Object.entries(values), ["roles", "richter"]];
}

describe("user management routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(admin as never);
    vi.mocked(signupCourtOf).mockResolvedValue(null);
  });

  describe("list", () => {
    it("lists the users with the names of their courts", async () => {
      vi.mocked(listUsers).mockResolvedValue([
        {
          id: "u1",
          name: "Judge A",
          email: "judge.a@example.com",
          roles: ["richter"],
          courtCode: "B2402",
        },
        {
          id: "u2",
          name: "Judge B",
          email: "judge.b@example.com",
          roles: ["richter"],
          courtCode: null,
        },
      ]);
      const outcome = await callLoader(listLoader, {
        request: new Request("http://localhost/admin/users"),
      });
      expect(outcome).toMatchObject({
        data: {
          saved: false,
          users: [
            { id: "u1", court: "Amtsgericht Biberach an der Riß" },
            { id: "u2", court: null },
          ],
        },
      });
    });
  });

  describe("adding a person", () => {
    it("creates a judge with the court and returns to the list", async () => {
      const outcome = await callAction(newAction, { request: post("/admin/users/neu", form()) });

      expect(insertUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
        name: "Judge A",
        email: "judge.a@example.com",
        roles: ["richter"],
        courtCode: "B2402",
      });
      expect(outcome).toMatchObject({ status: 302, location: "/admin/users?gespeichert" });
    });

    it("needs a court for a judge when the domain has none", async () => {
      const outcome = await callAction(newAction, {
        request: post("/admin/users/neu", form({ courtCode: "" })),
      });

      expect(signupCourtOf).toHaveBeenCalledWith({ name: "db" }, "judge.a@example.com");
      expect(outcome).toMatchObject({
        status: 400,
        data: { errors: { court: "Wählen Sie ein Gericht aus." } },
      });
      expect(insertUser).not.toHaveBeenCalled();
    });

    it("proposes the court of the domain and saves nothing until the admin confirms it", async () => {
      vi.mocked(signupCourtOf).mockResolvedValue("B2402");

      const outcome = await callAction(newAction, {
        request: post("/admin/users/neu", form({ courtCode: "" })),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: {
          values: { courtCode: "B2402", email: "Judge.A@Example.com" },
          errors: { court: undefined },
          prefilled: { domain: "example.com", court: "Amtsgericht Biberach an der Riß" },
        },
      });
      expect(insertUser).not.toHaveBeenCalled();
    });

    it("creates a person without the role richter without a court", async () => {
      await callAction(newAction, {
        request: post("/admin/users/neu", [
          ["name", "Guest C"],
          ["email", "guest.c@example.com"],
          ["courtCode", ""],
          ["roles", "klaeger"],
        ]),
      });

      expect(insertUser).toHaveBeenCalledWith(
        { name: "db" },
        "admin-1",
        expect.objectContaining({ roles: ["klaeger"], courtCode: null }),
      );
      expect(signupCourtOf).not.toHaveBeenCalled();
    });

    it("reports every invalid field and keeps what was typed", async () => {
      const outcome = await callAction(newAction, {
        request: post("/admin/users/neu", [
          ["name", " "],
          ["email", "not-an-address"],
          ["courtCode", "A1000S"],
          ["roles", "ADMIN"],
        ]),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: {
          values: { name: " ", email: "not-an-address", roles: ["ADMIN"], courtCode: "A1000S" },
          errors: {
            name: expect.any(String),
            email: expect.any(String),
            roles: expect.any(String),
            court: "Wählen Sie ein Gericht aus der Liste aus.",
          },
        },
      });
      expect(insertUser).not.toHaveBeenCalled();
    });

    it("reports an address that is already there", async () => {
      vi.mocked(insertUser).mockRejectedValue(new UserManagementError("Schon da."));

      const outcome = await callAction(newAction, { request: post("/admin/users/neu", form()) });

      expect(outcome).toMatchObject({ status: 400, data: { error: "Schon da." } });
    });
  });

  describe("editing a person", () => {
    const params = { userId: "u1" };
    const target = {
      id: "u1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter" as const],
      courtCode: "B2402",
    };

    beforeEach(() => vi.mocked(getUser).mockResolvedValue(target));

    it("loads the person with the court", async () => {
      const outcome = await callLoader(editLoader, {
        request: new Request("http://localhost/admin/users/u1"),
        params,
      });
      expect(outcome).toMatchObject({ data: { target } });
      expect(getUser).toHaveBeenCalledWith({ name: "db" }, "u1");
    });

    it("answers 404 for an unknown person", async () => {
      vi.mocked(getUser).mockResolvedValue(undefined);
      const outcome = await callLoader(editLoader, {
        request: new Request("http://localhost/admin/users/x"),
        params: { userId: "x" },
      });
      expect(outcome).toMatchObject({ thrown: true, status: 404 });
    });

    it("saves the name, the roles and a new court", async () => {
      const outcome = await callAction(editAction, {
        request: post("/admin/users/u1", [
          ["intent", "update"],
          ["name", "Judge Z"],
          ["roles", "richter"],
          ["courtCode", "D2000"],
        ]),
        params,
      });

      expect(updateUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
        id: "u1",
        name: "Judge Z",
        email: "",
        roles: ["richter"],
        courtCode: "D2000",
      });
      expect(outcome).toMatchObject({ status: 302, location: "/admin/users?gespeichert" });
    });

    it("keeps the court when the role richter is taken away", async () => {
      await callAction(editAction, {
        request: post("/admin/users/u1", [
          ["intent", "update"],
          ["name", "Judge A"],
          ["roles", "klaeger"],
          ["courtCode", "B2402"],
        ]),
        params,
      });

      expect(updateUser).toHaveBeenCalledWith(
        { name: "db" },
        "admin-1",
        expect.objectContaining({ roles: ["klaeger"], courtCode: "B2402" }),
      );
    });

    it.each([
      ["a judge", "richter"],
      ["a person without the role richter", "klaeger"],
    ])("refuses to clear the court of %s", async (_who, role) => {
      for (const fields of [[["courtCode", ""]], []] as Array<Array<[string, string]>>) {
        const outcome = await callAction(editAction, {
          request: post("/admin/users/u1", [
            ["intent", "update"],
            ["name", "Judge A"],
            ["roles", role],
            ...fields,
          ]),
          params,
        });

        expect(outcome).toMatchObject({
          status: 400,
          data: { errors: { court: "Wählen Sie ein Gericht aus." } },
        });
      }
      expect(updateUser).not.toHaveBeenCalled();
    });

    it("leaves a person without the role richter and without a court without one", async () => {
      vi.mocked(getUser).mockResolvedValue({ ...target, roles: ["klaeger"], courtCode: null });
      await callAction(editAction, {
        request: post("/admin/users/u1", [
          ["intent", "update"],
          ["name", "Guest C"],
          ["roles", "klaeger"],
          ["courtCode", ""],
        ]),
        params,
      });

      expect(updateUser).toHaveBeenCalledWith(
        { name: "db" },
        "admin-1",
        expect.objectContaining({ roles: ["klaeger"], courtCode: null }),
      );
    });

    it("needs a court for a judge", async () => {
      const outcome = await callAction(editAction, {
        request: post("/admin/users/u1", [
          ["intent", "update"],
          ["name", "Judge A"],
          ["roles", "richter"],
          ["courtCode", ""],
        ]),
        params,
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: { errors: { court: "Wählen Sie ein Gericht aus." } },
      });
      expect(updateUser).not.toHaveBeenCalled();
    });

    it("reports what the adapter refuses", async () => {
      vi.mocked(updateUser).mockRejectedValue(new UserManagementError("Nicht erlaubt."));
      const outcome = await callAction(editAction, {
        request: post("/admin/users/u1", [
          ["intent", "update"],
          ["name", "Judge A"],
          ["roles", "richter"],
          ["courtCode", "B2402"],
        ]),
        params,
      });
      expect(outcome).toMatchObject({ status: 400, data: { error: "Nicht erlaubt." } });
    });

    it("deletes the person and returns to the list", async () => {
      const outcome = await callAction(editAction, {
        request: post("/admin/users/u1", [["intent", "delete"]]),
        params,
      });
      expect(deleteUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", "u1");
      expect(outcome).toMatchObject({ status: 302, location: "/admin/users?gespeichert" });
    });

    it("answers 400 to a submit no button can send", async () => {
      const outcome = await callAction(editAction, {
        request: post("/admin/users/u1", [["intent", "other"]]),
        params,
      });
      expect(outcome).toMatchObject({ thrown: true, status: 400 });
    });
  });
});

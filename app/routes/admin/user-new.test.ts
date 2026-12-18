// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireAdmin } from "~/adapters/session/session";
import { DuplicateEmailError, insertUser } from "~/adapters/users/users.server";

import { action, loader } from "./user-new";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", async () => {
  class UserManagementError extends Error {}
  class DuplicateEmailError extends UserManagementError {
    constructor() {
      super("Eine Person mit dieser E‑Mail-Adresse existiert bereits");
    }
  }
  return { insertUser: vi.fn(), UserManagementError, DuplicateEmailError };
});
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };

function submit(kind: string, fields: Record<string, string>) {
  return callAction(action, {
    request: new Request(`http://localhost/admin/users/neu/${kind}`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { kind },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin as never);
});

describe("adding a judge", () => {
  it("offers the courts", async () => {
    const outcome = await callLoader(loader, {
      request: new Request("http://localhost/admin/users/neu/richter"),
      params: { kind: "richter" },
    });
    expect(outcome).toMatchObject({
      data: {
        kind: "richter",
        groups: expect.arrayContaining([
          { label: "Test", courts: [{ code: "F-TEST", name: "Testgericht" }] },
        ]),
      },
    });
  });

  it("creates the judge with the court and returns to the administration", async () => {
    const outcome = await submit("richter", {
      name: " Judge A ",
      email: " Judge.A@Example.com ",
      courtCode: "B2402",
    });
    expect(insertUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
      courtCode: "B2402",
    });
    expect(outcome).toMatchObject({ status: 302, location: "/admin" });
  });

  it("creates a judge without a name", async () => {
    await submit("richter", { name: "", email: "judge.a@example.com", courtCode: "B2402" });
    expect(insertUser).toHaveBeenCalledWith(
      { name: "db" },
      "admin-1",
      expect.objectContaining({ name: "" }),
    );
  });

  it("asks for the address and the court, one message per field", async () => {
    const outcome = await submit("richter", { name: "", email: "", courtCode: "" });
    expect(outcome).toMatchObject({
      status: 400,
      data: {
        values: { name: "", email: "", courtCode: "" },
        errors: {
          email: "Geben Sie eine E‑Mail-Adresse an",
          court: "Wählen Sie ein Gericht aus",
        },
      },
    });
    expect(insertUser).not.toHaveBeenCalled();
  });

  it("rejects an invalid address, a court not in the list and a name that is too long", async () => {
    const outcome = await submit("richter", {
      name: "J".repeat(201),
      email: "judge.a",
      courtCode: "Q0000",
    });
    expect(outcome).toMatchObject({
      status: 400,
      data: {
        errors: {
          name: "Geben Sie einen Namen mit höchstens 200 Zeichen an",
          email: "Geben Sie eine gültige E‑Mail-Adresse an",
          court: "Wählen Sie ein Gericht aus der Liste aus",
        },
      },
    });
  });

  it("says under the address field that the person exists already", async () => {
    vi.mocked(insertUser).mockRejectedValue(new DuplicateEmailError());
    const outcome = await submit("richter", { email: "judge.a@example.com", courtCode: "B2402" });
    expect(outcome).toMatchObject({
      status: 400,
      data: { errors: { email: "Eine Person mit dieser E‑Mail-Adresse existiert bereits" } },
    });
  });
});

describe("adding an administrator", () => {
  it("offers the courts, as an administrator can be a judge too", async () => {
    const outcome = await callLoader(loader, {
      request: new Request("http://localhost/admin/users/neu/admin"),
      params: { kind: "admin" },
    });
    expect(outcome.data).toMatchObject({
      kind: "admin",
      groups: expect.arrayContaining([
        { label: "Test", courts: [{ code: "F-TEST", name: "Testgericht" }] },
      ]),
    });
  });

  it("creates an administrator without a court, who is no judge", async () => {
    const outcome = await submit("admin", {
      name: "Admin B",
      email: "admin.b@example.com",
      courtCode: "",
    });
    expect(insertUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      name: "Admin B",
      email: "admin.b@example.com",
      roles: ["admin"],
      courtCode: null,
    });
    expect(outcome).toMatchObject({ status: 302, location: "/admin" });
  });

  it("creates an administrator with a court, who is a judge too", async () => {
    await submit("admin", { name: "", email: "admin.b@example.com", courtCode: "B2402" });
    expect(insertUser).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      name: "",
      email: "admin.b@example.com",
      roles: ["admin", "richter"],
      courtCode: "B2402",
    });
  });

  it("rejects a court that is not in the list", async () => {
    const outcome = await submit("admin", { email: "admin.b@example.com", courtCode: "Q0000" });
    expect(outcome).toMatchObject({
      status: 400,
      data: { errors: { court: "Wählen Sie ein Gericht aus der Liste aus" } },
    });
    expect(insertUser).not.toHaveBeenCalled();
  });

  it("only asks for the address", async () => {
    const outcome = await submit("admin", { email: "" });
    expect(outcome).toMatchObject({
      status: 400,
      data: { errors: { email: "Geben Sie eine E‑Mail-Adresse an" } },
    });
    expect(outcome).not.toMatchObject({ data: { errors: { court: expect.anything() } } });
  });
});

describe("another kind of person", () => {
  it("does not exist", async () => {
    expect(
      await callLoader(loader, {
        request: new Request("http://localhost/admin/users/neu/klaeger"),
        params: { kind: "klaeger" },
      }),
    ).toMatchObject({ thrown: true, status: 404 });
    expect(await submit("klaeger", { email: "a@example.com" })).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(insertUser).not.toHaveBeenCalled();
  });
});

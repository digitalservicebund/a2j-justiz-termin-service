// @vitest-environment node
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "../../database/types.ts";
import { insertUser, updateUser, UserManagementError } from "./users.server.ts";

vi.mock("../../database/database.ts", () => ({ getDb: vi.fn() }));

// The checks come before anything reaches the database, so it may refuse every call.
const db = {
  transaction: () => {
    throw new Error("the database is not reached");
  },
} as unknown as Kysely<Database>;

describe("updateUser", () => {
  const judge = { id: "u1", name: "Judge A", admin: false, courtCode: "B2402" };

  it("does not let administrators take the role admin from themselves", async () => {
    await expect(updateUser(db, "u1", { ...judge, admin: false })).rejects.toThrow(
      "Sie können sich die Rolle Admin nicht selbst entziehen.",
    );
  });

  it("refuses a person without a court and without the role admin", async () => {
    await expect(updateUser(db, "admin-1", { ...judge, courtCode: null })).rejects.toThrow(
      "Eine Person braucht ein Gericht oder die Rolle Admin.",
    );
  });

  it("refuses a court that cannot be picked", async () => {
    await expect(
      updateUser(db, "admin-1", { ...judge, courtCode: "Q0000" }),
    ).rejects.toBeInstanceOf(UserManagementError);
  });
});

describe("insertUser", () => {
  const person = { name: "", email: "person.a@example.com" };

  it("refuses a judge without a court and a court without a judge", async () => {
    await expect(
      insertUser(db, "admin-1", { ...person, roles: ["richter"], courtCode: null }),
    ).rejects.toThrow("Personen mit der Rolle Richter brauchen ein Gericht.");
    await expect(
      insertUser(db, "admin-1", { ...person, roles: ["admin"], courtCode: "B2402" }),
    ).rejects.toThrow("Nur Personen mit der Rolle Richter haben ein Gericht.");
  });
});

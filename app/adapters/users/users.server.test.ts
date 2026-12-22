// @vitest-environment node
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "~tests/fake-db";

import type { Database } from "../../database/types.ts";
import { deleteUser, insertUser, updateUser, UserManagementError } from "./users.server.ts";

vi.mock("../../database/database.ts", () => ({ getDb: vi.fn() }));
vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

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

describe("deleteUser", () => {
  it("removes the pending links of the address, without reading other rows as JSON", async () => {
    const { db: database, queries } = fakeDb((query) =>
      query.sql.startsWith('delete from "user"')
        ? { rows: [{ email: "person.a@example.com" }] }
        : {},
    );
    await deleteUser(database, "admin-1", "u1");
    const verification = queries.find((query) => query.sql.includes('"verification"'));
    // Better Auth keeps plain values there too; the cast must only reach magic links.
    expect(verification?.sql).toContain(
      `case when "identifier" like 'magic-link:%' then lower("value"::jsonb ->> 'email') end = $1`,
    );
    expect(verification?.parameters).toEqual(["person.a@example.com"]);
  });
});

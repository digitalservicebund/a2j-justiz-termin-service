// @vitest-environment node
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "~tests/fake-db";

import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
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

// A database in which the person had the given roles before the change.
const before = (roles: string[]) =>
  fakeDb((query) => {
    if (query.sql.startsWith('select "court_code", "roles"')) {
      return { rows: [{ court_code: null, roles }] };
    }
    if (query.sql.startsWith('delete from "twoFactor"')) return { rows: [{ id: "f1" }] };
    return {};
  });

describe("updateUser and the second factor", () => {
  const admin = { id: "u1", name: "Admin A", admin: true, courtCode: null };

  it("removes the factor in the same transaction when the role admin is taken away", async () => {
    const { db: database, queries } = before(["admin", "richter"]);
    await updateUser(database, "admin-1", { ...admin, admin: false, courtCode: "B2402" });
    const sql = queries.map((query) => query.sql);
    const removed = sql.findIndex((statement) => statement.startsWith('delete from "twoFactor"'));
    expect(removed).toBeGreaterThan(sql.indexOf("begin"));
    expect(removed).toBeLessThan(sql.indexOf("commit"));
    expect(logAudit).toHaveBeenCalledWith("auth.second-factor-reset", {
      actorId: "admin-1",
      userId: "u1",
      reason: "role-removed",
    });
  });

  it("keeps the factor of a person who stays an administrator", async () => {
    vi.mocked(logAudit).mockClear();
    const { db: database, queries } = before(["admin"]);
    await updateUser(database, "admin-1", { ...admin, name: "Admin B" });
    expect(queries.some((query) => query.sql.includes('"twoFactor"'))).toBe(false);
    expect(logAudit).not.toHaveBeenCalledWith("auth.second-factor-reset", expect.anything());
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

// @vitest-environment node
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "../../database/types.ts";
import { insertUser } from "./users.server.ts";

vi.mock("../../database/database.ts", () => ({ getDb: vi.fn() }));

// The checks come before anything reaches the database, so it may refuse every call.
const db = {
  transaction: () => {
    throw new Error("the database is not reached");
  },
} as unknown as Kysely<Database>;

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

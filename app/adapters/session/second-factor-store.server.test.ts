// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { logAudit } from "../../lib/infra/logging.ts";
import {
  hasSecondFactor,
  removeSecondFactor,
  resetSecondFactor,
  secondFactorState,
} from "./second-factor-store.server.ts";

vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

beforeEach(() => vi.clearAllMocks());

// The state for a database that answers with the given row.
const state = (row: unknown) =>
  secondFactorState(fakeDb(() => ({ rows: row ? [row] : [] })).db, "user-1", "session-1");

describe("secondFactorState", () => {
  it("is verified only with a confirmed factor and a session that proved it", async () => {
    expect(await state({ factorId: "f1", verifiedAt: new Date() })).toEqual({
      enrolled: true,
      verified: true,
    });
    expect(await state({ factorId: "f1", verifiedAt: null })).toEqual({
      enrolled: true,
      verified: false,
    });
  });

  it("is not enrolled without a confirmed factor, whatever the session says", async () => {
    expect(await state({ factorId: null, verifiedAt: new Date() })).toEqual({
      enrolled: false,
      verified: false,
    });
    expect(await state(undefined)).toEqual({ enrolled: false, verified: false });
  });

  it("reads only confirmed factors and the session of this user", async () => {
    const { db, queries } = fakeDb();
    await secondFactorState(db, "user-1", "session-1");
    expect(queries[0]!.sql).toContain('"twoFactor"."verified" = $1');
    expect(queries[0]!.parameters).toEqual([true, "session-1", "user-1"]);
  });
});

describe("removeSecondFactor", () => {
  it("deletes the factor and what the user's sessions proved with it", async () => {
    const { db, queries } = fakeDb((query) =>
      query.sql.startsWith("delete") ? { rows: [{ id: "f1" }] } : {},
    );
    expect(await removeSecondFactor(db, "user-1")).toBe(true);
    expect(queries.map((query) => query.sql)).toEqual([
      'delete from "twoFactor" where "userId" = $1 returning "id"',
      'update "user" set "twoFactorEnabled" = $1 where "id" = $2',
      'update "session" set "second_factor_verified_at" = $1 where "userId" = $2',
    ]);
    expect(queries[2]!.parameters).toEqual([null, "user-1"]);
  });

  it("says when there was no factor", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));
    expect(await removeSecondFactor(db, "user-1")).toBe(false);
  });
});

// A database in which the user had a factor to delete, or none.
const removing = (removed: boolean) =>
  fakeDb((query) => (query.sql.startsWith("delete") && removed ? { rows: [{ id: "f1" }] } : {}));

describe("resetSecondFactor", () => {
  it("removes the factor of another user and records who did it and why", async () => {
    const { db, queries } = removing(true);
    await resetSecondFactor(db, "admin-1", "user-1", "admin");
    expect(queries[0]!.sql).toMatch(/^delete from "twoFactor"/);
    expect(logAudit).toHaveBeenCalledWith("auth.second-factor-reset", {
      actorId: "admin-1",
      userId: "user-1",
      reason: "admin",
    });
  });

  it("records nothing when there was no factor", async () => {
    await resetSecondFactor(removing(false).db, "cli", "user-1", "cli");
    expect(logAudit).not.toHaveBeenCalled();
  });

  it("does not let anyone reset their own factor", async () => {
    const { db, queries } = removing(true);
    await expect(resetSecondFactor(db, "admin-1", "admin-1", "admin")).rejects.toThrow(
      "nobody resets their own",
    );
    expect(queries).toEqual([]);
  });
});

describe("hasSecondFactor", () => {
  it("counts only a confirmed factor", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "f1" }] }));
    expect(await hasSecondFactor(db, "user-1")).toBe(true);
    expect(queries[0]!.sql).toContain('"verified" = $2');
    expect(await hasSecondFactor(fakeDb(() => ({ rows: [] })).db, "user-1")).toBe(false);
  });
});

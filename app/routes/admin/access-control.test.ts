// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdmin } from "~/adapters/session/session";
import { hasRole, NewUserSchema, UserRoleSchema } from "~/core/domain/user";

import { action as adminAction, loader as adminLoader } from "./admin";
import { action as newDomainAction, loader as newDomainLoader } from "./domain-new";
import { action as editUserAction, loader as editUserLoader } from "./user-edit";
import { action as newUserAction, loader as newUserLoader } from "./user-new";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/users.server", () => ({
  listUsers: vi.fn(),
  insertUser: vi.fn(),
  findUser: vi.fn(),
  updateUser: vi.fn(),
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
vi.mock("~/adapters/session/second-factor-store.server", () => ({
  hasSecondFactor: vi.fn(),
  resetSecondFactor: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({}) }));

const user = (roles: Array<"admin" | "richter">) => ({
  id: "test-user",
  ...NewUserSchema.parse({ email: "test@example.com", name: "", roles }),
});

describe("protected route entry points", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires administrator permission on every page of the administration", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireAdmin).mockRejectedValue(forbidden);
    const request = new Request("http://localhost/admin");
    const params = { kind: "richter" };
    await expect(adminLoader({ request })).rejects.toBe(forbidden);
    await expect(adminAction({ request })).rejects.toBe(forbidden);
    await expect(newUserLoader({ request, params })).rejects.toBe(forbidden);
    await expect(newUserAction({ request, params })).rejects.toBe(forbidden);
    await expect(newDomainLoader({ request })).rejects.toBe(forbidden);
    await expect(newDomainAction({ request })).rejects.toBe(forbidden);
    await expect(editUserLoader({ request, params: { userId: "u1" } })).rejects.toBe(forbidden);
    await expect(editUserAction({ request, params: { userId: "u1" } })).rejects.toBe(forbidden);
  });

  it("knows only the roles admin and richter", () => {
    expect(UserRoleSchema.options).toEqual(["admin", "richter"]);
  });

  it("normalizes provisioned addresses, keeps an empty name and rejects invalid roles", () => {
    expect(
      NewUserSchema.parse({ email: " ADMIN@example.com ", name: " ", roles: ["admin"] }),
    ).toEqual({ email: "admin@example.com", name: "", roles: ["admin"] });
    for (const roles of [[], ["richter", "richter"], ["ADMIN"], ["klaeger"]]) {
      expect(NewUserSchema.safeParse({ email: "a@example.com", name: "A", roles }).success).toBe(
        false,
      );
    }
    expect(
      NewUserSchema.safeParse({ email: "a@example.com", name: "A".repeat(201), roles: ["admin"] })
        .success,
    ).toBe(false);
  });

  it("grants each role on its own, so an admin is a judge only with that role too", () => {
    expect(hasRole(user(["admin"]), "richter")).toBe(false);
    expect(hasRole(user(["admin", "richter"]), "richter")).toBe(true);
    expect(hasRole(user(["richter"]), "richter")).toBe(true);
    expect(hasRole(user(["richter"]), "admin")).toBe(false);
  });
});

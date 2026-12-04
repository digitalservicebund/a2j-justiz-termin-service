// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdmin } from "~/adapters/session/session";
import { hasRole, NewUserSchema, UserRoleSchema } from "~/core/domain/user";

import { action as editUserAction, loader as editUserLoader } from "./user-edit";
import { action as newUserAction, loader as newUserLoader } from "./user-new";
import { loader as adminLoader } from "./users";

vi.mock("~/adapters/session/session", () => ({
  requireAdmin: vi.fn(),
}));
vi.mock("~/adapters/users/users.server", () => ({
  listUsers: vi.fn(),
  getUser: vi.fn(),
  insertUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  UserManagementError: class UserManagementError extends Error {},
}));
vi.mock("~/adapters/users/allowed-domains.server", () => ({ signupCourtOf: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({}) }));

describe("protected route entry points", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires administrator permission on every page of the user management", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireAdmin).mockRejectedValue(forbidden);
    const request = new Request("http://localhost/admin/users");
    const params = { userId: "u1" };
    await expect(adminLoader({ request })).rejects.toBe(forbidden);
    await expect(newUserLoader({ request })).rejects.toBe(forbidden);
    await expect(newUserAction({ request })).rejects.toBe(forbidden);
    await expect(editUserLoader({ request, params })).rejects.toBe(forbidden);
    await expect(editUserAction({ request, params })).rejects.toBe(forbidden);
  });

  it("normalizes provisioned addresses and rejects invalid roles", () => {
    expect(
      NewUserSchema.parse({
        email: " ADMIN@example.com ",
        name: " Admin ",
        roles: ["admin", "richter"],
      }),
    ).toEqual({ email: "admin@example.com", name: "Admin", roles: ["admin", "richter"] });
    expect(
      NewUserSchema.safeParse({
        email: "admin@example.com",
        name: "Admin",
        roles: ["ADMIN"],
      }).success,
    ).toBe(false);
    for (const roles of [[], ["richter", "richter"]]) {
      expect(NewUserSchema.safeParse({ email: "a@example.com", name: "A", roles }).success).toBe(
        false,
      );
    }
  });

  it("accepts every nonempty role combination and grants exactly the expected access", () => {
    const available = UserRoleSchema.options;
    for (let mask = 1; mask < 1 << available.length; mask++) {
      const roles = available.filter((_, index) => mask & (1 << index));
      const user = {
        id: "test-user",
        ...NewUserSchema.parse({ email: "test@example.com", name: "Test", roles }),
      };
      for (const role of available) {
        expect(hasRole(user, role)).toBe(roles.includes("admin") || roles.includes(role));
      }
    }
  });
});

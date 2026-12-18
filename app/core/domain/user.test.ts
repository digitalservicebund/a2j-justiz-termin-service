import { describe, expect, it } from "vitest";

import { hasRole, rolesFrom, type AuthUser, type UserRole } from "./user.ts";

const userWith = (roles: UserRole[]): AuthUser => ({
  id: "u1",
  name: "Person A",
  email: "person.a@example.com",
  roles,
});

describe("hasRole", () => {
  it("treats the roles as independent", () => {
    expect(hasRole(userWith(["admin"]), "admin")).toBe(true);
    expect(hasRole(userWith(["admin"]), "richter")).toBe(false);
    expect(hasRole(userWith(["richter"]), "admin")).toBe(false);
    expect(hasRole(userWith(["admin", "richter"]), "richter")).toBe(true);
  });
});

describe("rolesFrom", () => {
  it("makes a person with a court a judge, and an administrator only when asked", () => {
    expect(rolesFrom({ admin: false, courtCode: "B2402" })).toEqual(["richter"]);
    expect(rolesFrom({ admin: true, courtCode: null })).toEqual(["admin"]);
    expect(rolesFrom({ admin: true, courtCode: "F-TEST" })).toEqual(["admin", "richter"]);
    expect(rolesFrom({ admin: false, courtCode: null })).toEqual([]);
  });
});

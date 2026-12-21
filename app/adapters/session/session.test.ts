// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { logAudit } from "../../lib/infra/logging.ts";
import { getSessionUser, requireAdmin, requireRole } from "./session.ts";

const { getSession, findUser } = vi.hoisted(() => ({
  getSession: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());
vi.mock("../../lib/auth/auth.server.ts", () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock("../../database/database.ts", () => ({
  getDb: () => ({
    selectFrom: () => ({
      select: () => ({ where: () => ({ executeTakeFirst: findUser }) }),
    }),
  }),
}));

const user = {
  id: "user-1",
  name: "Test user",
  email: "test@example.com",
  roles: ["richter"],
};
const request = new Request("http://localhost/home");

describe("session access checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ user: { id: user.id } });
    findUser.mockResolvedValue(user);
  });

  it("redirects unauthenticated users to login", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireRole(request, "richter")).rejects.toMatchObject({
      status: 302,
      headers: expect.any(Headers),
    });
    expect(findUser).not.toHaveBeenCalled();
  });

  it("does not authorize a deleted user even if a session was returned", async () => {
    findUser.mockResolvedValue(undefined);
    expect(await getSessionUser(request)).toBeNull();
  });

  it("uses the database role rather than stale session data", async () => {
    getSession.mockResolvedValue({ user: { ...user, roles: ["admin"] } });
    await expect(requireAdmin(request)).rejects.toMatchObject({ status: 403 });
    await expect(requireRole(request, "admin")).rejects.toMatchObject({ status: 403 });
    expect(await requireRole(request, "richter")).toEqual(user);
  });

  it("lets an administrator into the administration but not onto the judges' pages", async () => {
    findUser.mockResolvedValue({ ...user, roles: ["admin"] });
    expect(await requireAdmin(request)).toMatchObject({ roles: ["admin"] });
    expect(await requireRole(request, "admin")).toMatchObject({ roles: ["admin"] });
    await expect(requireRole(request, "richter")).rejects.toMatchObject({ status: 403 });
  });

  it("lets an administrator who is also a judge onto both", async () => {
    findUser.mockResolvedValue({ ...user, roles: ["admin", "richter"] });
    expect(await requireAdmin(request)).toBeDefined();
    expect(await requireRole(request, "richter")).toBeDefined();
  });

  it("authorizes the assigned role but not the administration", async () => {
    findUser.mockResolvedValue({ ...user, roles: ["richter"] });
    expect(await requireRole(request, "richter")).toBeDefined();
    await expect(requireRole(request, "admin")).rejects.toMatchObject({ status: 403 });
    await expect(requireAdmin(request)).rejects.toMatchObject({ status: 403 });
  });

  it("records a denied role check with the user and the role the page needs", async () => {
    findUser.mockResolvedValue({ ...user, roles: ["richter"] });
    await expect(requireAdmin(request)).rejects.toMatchObject({ status: 403 });
    await expect(requireRole(request, "admin")).rejects.toMatchObject({ status: 403 });
    expect(logAudit).toHaveBeenCalledTimes(2);
    expect(logAudit).toHaveBeenCalledWith("auth.access-denied", {
      actorId: "user-1",
      requiredRole: "admin",
    });
  });

  it("records nothing when the role check passes or nobody is signed in", async () => {
    findUser.mockResolvedValue({ ...user, roles: ["admin", "richter"] });
    await requireAdmin(request);
    await requireRole(request, "richter");
    getSession.mockResolvedValue(null);
    await expect(requireRole(request, "richter")).rejects.toMatchObject({ status: 302 });
    expect(logAudit).not.toHaveBeenCalled();
  });
});

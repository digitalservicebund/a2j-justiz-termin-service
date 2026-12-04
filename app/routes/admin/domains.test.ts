// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireAdmin } from "~/adapters/session/session";
import {
  AllowedDomainError,
  deleteAllowedDomain,
  getAllowedDomain,
  insertAllowedDomain,
  listAllowedDomains,
  setAllowedDomainCourt,
} from "~/adapters/users/allowed-domains.server";

import { action as editAction, loader as editLoader } from "./domain-edit";
import { action as newAction, loader as newLoader } from "./domain-new";
import { action, loader } from "./domains";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/allowed-domains.server", () => ({
  AllowedDomainError: class AllowedDomainError extends Error {},
  deleteAllowedDomain: vi.fn(),
  getAllowedDomain: vi.fn(),
  insertAllowedDomain: vi.fn(),
  listAllowedDomains: vi.fn(),
  setAllowedDomainCourt: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

function post(url: string, values: Record<string, string>) {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { Origin: "http://localhost" },
    body: new URLSearchParams(values),
  });
}

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };

describe("admin domains routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(admin as never);
  });

  it("require administrator permission on every entry point", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireAdmin).mockRejectedValue(forbidden);
    const get = new Request("http://localhost/admin/domains");
    const params = { domain: "example.com" };
    await expect(loader({ request: get })).rejects.toBe(forbidden);
    await expect(
      action({ request: post("/admin/domains", { intent: "delete", domain: "example.com" }) }),
    ).rejects.toBe(forbidden);
    await expect(newLoader({ request: get })).rejects.toBe(forbidden);
    await expect(
      newAction({ request: post("/admin/domains/neu", { domain: "example.com" }) }),
    ).rejects.toBe(forbidden);
    await expect(editLoader({ request: get, params })).rejects.toBe(forbidden);
    await expect(
      editAction({ request: post("/admin/domains/example.com", {}), params }),
    ).rejects.toBe(forbidden);
    expect(insertAllowedDomain).not.toHaveBeenCalled();
    expect(deleteAllowedDomain).not.toHaveBeenCalled();
    expect(setAllowedDomainCourt).not.toHaveBeenCalled();
  });

  describe("list", () => {
    it("lists the allowed domains with the names of their courts", async () => {
      vi.mocked(listAllowedDomains).mockResolvedValue([
        { domain: "example.com", courtCode: "B2402" },
        { domain: "court-x.example.com", courtCode: null },
      ]);
      expect(
        await loader({ request: new Request("http://localhost/admin/domains?gespeichert") }),
      ).toEqual({
        user: admin,
        saved: true,
        domains: [
          { domain: "example.com", court: "Amtsgericht Biberach an der Riß" },
          { domain: "court-x.example.com", court: null },
        ],
      });
    });

    it("removes a domain", async () => {
      const result = await action({
        request: post("/admin/domains", { intent: "delete", domain: "example.com" }),
      });
      expect(deleteAllowedDomain).toHaveBeenCalledWith({ name: "db" }, "admin-1", "example.com");
      expect(result).toMatchObject({ data: { success: expect.any(String) } });
    });

    it.each<Record<string, string>>([
      { intent: "delete", domain: "not a domain" },
      { intent: "delete" },
      { intent: "create", domain: "example.com" },
      { domain: "example.com" },
    ])("rejects invalid input %j", async (values) => {
      expect(await action({ request: post("/admin/domains", values) })).toMatchObject({
        init: { status: 400 },
        data: { error: expect.any(String) },
      });
      expect(deleteAllowedDomain).not.toHaveBeenCalled();
    });

    it("reports an unknown domain and does not hide unexpected failures", async () => {
      vi.mocked(deleteAllowedDomain).mockRejectedValueOnce(new AllowedDomainError("Nicht da."));
      expect(
        await action({
          request: post("/admin/domains", { intent: "delete", domain: "example.com" }),
        }),
      ).toMatchObject({ init: { status: 400 }, data: { error: "Nicht da." } });
      vi.mocked(deleteAllowedDomain).mockRejectedValueOnce(new Error("db down"));
      await expect(
        action({ request: post("/admin/domains", { intent: "delete", domain: "example.com" }) }),
      ).rejects.toThrow("db down");
    });
  });

  describe("adding a domain", () => {
    it("offers the courts to pick from", async () => {
      const result = await newLoader({
        request: new Request("http://localhost/admin/domains/neu"),
      });
      expect(result.groups.length).toBeGreaterThan(0);
    });

    it("adds a normalized domain with its court and returns to the list", async () => {
      const outcome = await callAction(newAction, {
        request: post("/admin/domains/neu", { domain: " Example.COM ", courtCode: "B2402" }),
      });
      expect(insertAllowedDomain).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
        domain: "example.com",
        courtCode: "B2402",
      });
      expect(outcome).toMatchObject({ status: 302, location: "/admin/domains?gespeichert" });
    });

    it("needs a valid domain and a court, and keeps what was typed", async () => {
      const outcome = await callAction(newAction, {
        request: post("/admin/domains/neu", { domain: "person@example.com", courtCode: "" }),
      });
      expect(outcome).toMatchObject({
        status: 400,
        data: {
          domain: "person@example.com",
          courtCode: "",
          errors: {
            domain: "Geben Sie eine gültige Domain ein, zum Beispiel example.com.",
            court: "Wählen Sie ein Gericht aus.",
          },
        },
      });
      expect(insertAllowedDomain).not.toHaveBeenCalled();
    });

    it("rejects a court that cannot be picked", async () => {
      const outcome = await callAction(newAction, {
        request: post("/admin/domains/neu", { domain: "example.com", courtCode: "A1000S" }),
      });
      expect(outcome).toMatchObject({
        status: 400,
        data: { errors: { court: "Wählen Sie ein Gericht aus der Liste aus." } },
      });
      expect(insertAllowedDomain).not.toHaveBeenCalled();
    });

    it("reports a domain that is already there", async () => {
      vi.mocked(insertAllowedDomain).mockRejectedValue(new AllowedDomainError("Schon da."));
      const outcome = await callAction(newAction, {
        request: post("/admin/domains/neu", { domain: "example.com", courtCode: "B2402" }),
      });
      expect(outcome).toMatchObject({ status: 400, data: { error: "Schon da." } });
    });
  });

  describe("changing the court of a domain", () => {
    const params = { domain: "example.com" };

    beforeEach(() => {
      vi.mocked(getAllowedDomain).mockResolvedValue({ domain: "example.com", courtCode: null });
    });

    it("loads the domain with its court", async () => {
      const result = await editLoader({
        request: new Request("http://localhost/admin/domains/example.com"),
        params,
      });
      expect(result).toMatchObject({ domain: "example.com", courtCode: null });
      expect(getAllowedDomain).toHaveBeenCalledWith({ name: "db" }, "example.com");
    });

    it.each(["not a domain", "unknown.example.com"])(
      "answers 404 for a domain that is not allowed: %s",
      async (domain) => {
        vi.mocked(getAllowedDomain).mockResolvedValue(undefined);
        const outcome = await callLoader(editLoader, {
          request: new Request("http://localhost/admin/domains/x"),
          params: { domain },
        });
        expect(outcome).toMatchObject({ thrown: true, status: 404 });
      },
    );

    it("saves the court and returns to the list", async () => {
      const outcome = await callAction(editAction, {
        request: post("/admin/domains/example.com", { courtCode: "D2000" }),
        params,
      });
      expect(setAllowedDomainCourt).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
        domain: "example.com",
        courtCode: "D2000",
      });
      expect(outcome).toMatchObject({ status: 302, location: "/admin/domains?gespeichert" });
    });

    it.each([
      ["", "Wählen Sie ein Gericht aus."],
      ["Q0000", "Wählen Sie ein Gericht aus der Liste aus."],
    ])("rejects the court %j", async (courtCode, message) => {
      const outcome = await callAction(editAction, {
        request: post("/admin/domains/example.com", { courtCode }),
        params,
      });
      expect(outcome).toMatchObject({ status: 400, data: { courtCode, error: message } });
      expect(setAllowedDomainCourt).not.toHaveBeenCalled();
    });

    it("refuses to clear a court the domain has", async () => {
      vi.mocked(getAllowedDomain).mockResolvedValue({ domain: "example.com", courtCode: "B2402" });
      for (const body of [{ courtCode: "" }, {}] as Array<Record<string, string>>) {
        const outcome = await callAction(editAction, {
          request: post("/admin/domains/example.com", body),
          params,
        });
        expect(outcome).toMatchObject({
          status: 400,
          data: { courtCode: "", error: "Wählen Sie ein Gericht aus." },
        });
      }
      expect(setAllowedDomainCourt).not.toHaveBeenCalled();
    });
  });
});

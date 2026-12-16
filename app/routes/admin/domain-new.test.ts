// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction } from "~tests/route";

import { requireAdmin } from "~/adapters/session/session";
import { DuplicateDomainError, insertAllowedDomain } from "~/adapters/users/allowed-domains.server";

import { action } from "./domain-new";

vi.mock("~/adapters/session/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("~/adapters/users/allowed-domains.server", async () => {
  class AllowedDomainError extends Error {}
  class DuplicateDomainError extends AllowedDomainError {
    constructor() {
      super("Diese Domain existiert bereits");
    }
  }
  return { insertAllowedDomain: vi.fn(), AllowedDomainError, DuplicateDomainError };
});
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };

function submit(fields: Record<string, string>) {
  return callAction(action, {
    request: new Request("http://localhost/admin/domains/neu", {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin as never);
});

describe("adding a domain", () => {
  it("allows the domain with its court and returns to the administration", async () => {
    const outcome = await submit({ domain: " Court-X.Example.com ", courtCode: "F-TEST" });
    expect(insertAllowedDomain).toHaveBeenCalledWith({ name: "db" }, "admin-1", {
      domain: "court-x.example.com",
      courtCode: "F-TEST",
    });
    expect(outcome).toMatchObject({ status: 302, location: "/admin" });
  });

  it("asks for the domain and the court, which starts empty", async () => {
    expect(await submit({ domain: "", courtCode: "" })).toMatchObject({
      status: 400,
      data: {
        errors: { domain: "Geben Sie eine Domain an", court: "Wählen Sie ein Gericht aus" },
      },
    });
    expect(insertAllowedDomain).not.toHaveBeenCalled();
  });

  it("rejects an invalid domain and a court not in the list", async () => {
    expect(await submit({ domain: "person@example.com", courtCode: "Q0000" })).toMatchObject({
      status: 400,
      data: {
        domain: "person@example.com",
        errors: {
          domain: "Geben Sie eine gültige Domain an",
          court: "Wählen Sie ein Gericht aus der Liste aus",
        },
      },
    });
  });

  it("says under the domain field that it exists already", async () => {
    vi.mocked(insertAllowedDomain).mockRejectedValue(new DuplicateDomainError());
    expect(await submit({ domain: "example.com", courtCode: "F-TEST" })).toMatchObject({
      status: 400,
      data: { errors: { domain: "Diese Domain existiert bereits" } },
    });
  });

  it("answers a court search without JavaScript with the form as typed and saves nothing", async () => {
    const outcome = await submit({
      domain: "example.com",
      "gericht-suche": "B2402",
      courtCode: "",
    });
    expect(outcome).toMatchObject({
      status: 200,
      data: {
        domain: "example.com",
        errors: {},
        search: { total: 1, courts: [{ code: "B2402" }] },
      },
    });
    expect(insertAllowedDomain).not.toHaveBeenCalled();
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log, logAudit } from "~/lib/infra/logging";

import { loader } from "./auth";

const { handler } = vi.hoisted(() => ({ handler: vi.fn() }));
vi.mock("~/lib/auth/auth.server", () => ({ getAuth: () => ({ handler }) }));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());

const VERIFY = "http://localhost/verhandlungstermin-finder/api/auth/magic-link/verify?token=t-1";

function redirectTo(location: string, setCookie?: string) {
  const headers = new Headers({ Location: location });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(null, { status: 302, headers });
}

describe("auth route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("passes Better Auth's answer through unchanged", async () => {
    const answer = redirectTo("/verhandlungstermin-finder/?error=INVALID_TOKEN");
    handler.mockResolvedValue(answer);
    expect(await loader({ request: new Request(VERIFY) })).toBe(answer);
  });

  it("records a magic link that did not sign anyone in, with Better Auth's error code", async () => {
    handler.mockResolvedValue(redirectTo("/verhandlungstermin-finder/?error=INVALID_TOKEN"));
    await loader({ request: new Request(VERIFY) });
    expect(logAudit).toHaveBeenCalledWith("auth.sign-in-failed", {
      actorId: "anonymous",
      reason: "INVALID_TOKEN",
    });
  });

  it("logs no other text from the address as the reason", async () => {
    handler.mockResolvedValue(
      redirectTo("http://localhost/x?error=person.a%40example.com&token=t-1"),
    );
    await loader({ request: new Request(VERIFY) });
    expect(logAudit).toHaveBeenCalledWith("auth.sign-in-failed", {
      actorId: "anonymous",
      reason: "unknown",
    });
    expect(allLogged(log, logAudit)).not.toMatch(/example\.com|t-1/);
  });

  it("records nothing here when the link signed the person in", async () => {
    handler.mockResolvedValue(
      redirectTo(
        "/verhandlungstermin-finder/overview",
        "jts.session_token=abc.def; Path=/verhandlungstermin-finder; HttpOnly",
      ),
    );
    await loader({ request: new Request(VERIFY) });
    expect(logAudit).not.toHaveBeenCalled();
  });

  it("records nothing for other Better Auth endpoints", async () => {
    handler.mockResolvedValue(Response.json(null));
    await loader({
      request: new Request("http://localhost/verhandlungstermin-finder/api/auth/get-session"),
    });
    expect(logAudit).not.toHaveBeenCalled();
  });
});

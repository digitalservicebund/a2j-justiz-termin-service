// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log, logAudit } from "~/lib/infra/logging";

import { action, loader } from "./auth";

const { handler } = vi.hoisted(() => ({ handler: vi.fn() }));
vi.mock("~/lib/auth/auth.server", () => ({
  getAuth: () => ({ handler }),
  MAGIC_LINK_REQUEST_PATH: "/sign-in/magic-link",
  MAGIC_LINK_VERIFY_PATH: "/magic-link/verify",
  RATE_LIMITED_ERROR: "RATE_LIMITED",
}));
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

  it("sends a link opened too often from one IP address to the start page, which says so", async () => {
    handler.mockResolvedValue(Response.json({ message: "Too many requests." }, { status: 429 }));
    const response = await loader({ request: new Request(VERIFY) });
    expect(response.status).toBe(302);
    // React Router puts the base path in front.
    expect(response.headers.get("Location")).toBe("/?error=RATE_LIMITED");
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-throttled", {
      actorId: "anonymous",
      limit: "ip",
    });
    expect(logAudit).not.toHaveBeenCalledWith("auth.sign-in-failed", expect.anything());
  });

  it("records a request for a link that the IP address may not make any more", async () => {
    const tooMany = Response.json({ message: "Too many requests." }, { status: 429 });
    handler.mockResolvedValue(tooMany);
    const request = new Request(
      "http://localhost/verhandlungstermin-finder/api/auth/sign-in/magic-link",
      { method: "POST" },
    );
    expect(await action({ request })).toBe(tooMany);
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-throttled", {
      actorId: "anonymous",
      limit: "ip",
    });
  });

  it("records nothing when another endpoint answers 429", async () => {
    handler.mockResolvedValue(Response.json(null, { status: 429 }));
    const request = new Request("http://localhost/verhandlungstermin-finder/api/auth/sign-out", {
      method: "POST",
    });
    await action({ request });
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

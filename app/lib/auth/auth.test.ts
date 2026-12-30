// @vitest-environment node
import { betterAuth } from "better-auth";
import { magicLink, twoFactor } from "better-auth/plugins";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { addressKey } from "../../adapters/users/magic-link-throttle.server.ts";
import { settleBackgroundTasks } from "../infra/background-tasks.ts";
import { requireEnv } from "../infra/env.ts";
import { log, logAudit } from "../infra/logging.ts";
import { getAuth } from "./auth.server.ts";

const { canSignIn, findUserIdByEmail, signupCourtOf, sendMail, close, takeMagicLinkAllowance } =
  vi.hoisted(() => ({
    canSignIn: vi.fn(),
    findUserIdByEmail: vi.fn(),
    signupCourtOf: vi.fn(),
    sendMail: vi.fn(),
    close: vi.fn(),
    takeMagicLinkAllowance: vi.fn(),
  }));

vi.mock("better-auth", () => ({ betterAuth: vi.fn((options) => ({ options })) }));
vi.mock("better-auth/plugins", () => ({
  magicLink: vi.fn(() => ({ id: "magic-link" })),
  twoFactor: vi.fn(() => ({
    id: "two-factor",
    endpoints: {
      enableTwoFactor: { path: "/two-factor/enable" },
      disableTwoFactor: { path: "/two-factor/disable" },
      verifyTOTP: { path: "/two-factor/verify-totp" },
    },
  })),
}));
vi.mock("../../database/database.ts", () => ({ getDb: () => ({ name: "db" }) }));
vi.mock("../../adapters/users/users.server.ts", () => ({ canSignIn, findUserIdByEmail }));
vi.mock("../../adapters/users/magic-link-throttle.server.ts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  takeMagicLinkAllowance,
}));
vi.mock("../../adapters/users/allowed-domains.server.ts", () => ({
  signupCourtOf,
}));
vi.mock("../infra/smtp.ts", () => ({
  createSmtpTransport: () => ({ sendMail, close }),
}));
vi.mock("../infra/env.ts", () => ({ requireEnv: vi.fn(() => "http://localhost:3000") }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

getAuth();
const options = vi.mocked(betterAuth).mock.calls[0]![0]!;
const plugin = vi.mocked(magicLink).mock.calls[0]![0];
const twoFactorOptions = vi.mocked(twoFactor).mock.calls[0]![0];
const environmentReads = vi.mocked(requireEnv).mock.calls.map(([name]) => name);

// sendMagicLink returns before the mail is sent; this waits for it.
async function requestLink(email: string) {
  await plugin.sendMagicLink({ email, url: "http://localhost/link", token: "test" });
  expect(await settleBackgroundTasks(1000)).toBe(0);
}

describe("magic-link configuration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    takeMagicLinkAllowance.mockResolvedValue(true);
  });

  it("uses BASE_URL as the canonical auth origin", () => {
    expect(environmentReads).toEqual(["BASE_URL"]);
    expect(options.baseURL).toBe("http://localhost:3000");
  });

  it("serves Better Auth under the base path", () => {
    expect(options.basePath).toBe("/verhandlungstermin-finder/api/auth");
  });

  it("prefixes and scopes the cookies to this app", () => {
    expect(options.advanced).toMatchObject({
      cookiePrefix: "jts",
      defaultCookieAttributes: { path: "/verhandlungstermin-finder" },
    });
  });

  it("stores only hashed, short-lived tokens", () => {
    expect(plugin).toMatchObject({ storeToken: "hashed", expiresIn: 300 });
    expect(options.user?.additionalFields?.roles).toMatchObject({ type: "string[]", input: false });
    expect(options.session?.cookieCache?.enabled).toBe(false);
  });

  it("limits requests per IP address in the database, generously for the magic link", () => {
    expect(options.rateLimit).toEqual({
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/magic-link": { window: 600, max: 20 },
        "/magic-link/verify": { window: 60, max: 20 },
      },
    });
  });

  it("never sends email to an address outside the user list and allowed domains", async () => {
    canSignIn.mockResolvedValue(false);
    await requestLink("unknown@example.com");
    expect(sendMail).not.toHaveBeenCalled();
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-refused", { actorId: "anonymous" });
  });

  it("counts every address against its limit, keyed by an HMAC of the address", async () => {
    canSignIn.mockResolvedValue(false);
    await requestLink(" Unknown@Example.com ");
    const key = addressKey("unknown@example.com", "sender@example.com");
    expect(takeMagicLinkAllowance).toHaveBeenCalledWith({ name: "db" }, key);
    expect(key).not.toContain("example");
    expect(key).not.toBe(addressKey("unknown@example.com", "another secret"));
  });

  it("sends no mail once the address reached its limit, and records that", async () => {
    canSignIn.mockResolvedValue(true);
    takeMagicLinkAllowance.mockResolvedValue(false);
    await requestLink("known@example.com");
    expect(canSignIn).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-throttled", {
      actorId: "anonymous",
      limit: "email",
    });
    expect(allLogged(log, logAudit)).not.toContain("known@example.com");
  });

  it("returns before the mail is sent, so the answer does not show whether one goes out", async () => {
    canSignIn.mockResolvedValue(true);
    findUserIdByEmail.mockResolvedValue("user-1");
    const gate: { open?: () => void } = {};
    sendMail.mockReturnValue(
      new Promise<void>((resolve) => {
        gate.open = resolve;
      }),
    );
    await plugin.sendMagicLink({
      email: "known@example.com",
      url: "http://localhost/link",
      token: "test",
    });
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalled());
    expect(logAudit).not.toHaveBeenCalledWith("auth.magic-link-sent", expect.anything());
    gate.open!();
    expect(await settleBackgroundTasks(1000)).toBe(0);
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-sent", {
      actorId: "user-1",
      variant: "login",
    });
  });

  it("normalizes the address and emails it when sign-in is allowed", async () => {
    canSignIn.mockResolvedValue(true);
    findUserIdByEmail.mockResolvedValue("user-1");
    await requestLink("Known@Example.com");
    expect(canSignIn).toHaveBeenCalledWith({ name: "db" }, "Known@Example.com");
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "known@example.com",
        subject: "Anmelden beim Verhandlungstermin-Finder",
        text: expect.stringContaining("http://localhost/link"),
        html: expect.stringContaining("http://localhost/link"),
        attachments: [expect.objectContaining({ cid: expect.any(String) })],
      }),
    );
    expect(close).toHaveBeenCalledOnce();
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-sent", {
      actorId: "user-1",
      variant: "login",
    });
  });

  it("sends the verification mail to an address without an account", async () => {
    canSignIn.mockResolvedValue(true);
    findUserIdByEmail.mockResolvedValue(undefined);
    await requestLink("new@example.com");
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: "Verifizieren Sie Ihre E-Mail-Adresse" }),
    );
    expect(logAudit).toHaveBeenCalledWith("auth.magic-link-sent", {
      actorId: "anonymous",
      variant: "signup",
    });
  });

  it("logs mail delivery failures, as nobody waits for them, and closes the transport", async () => {
    canSignIn.mockResolvedValue(true);
    sendMail.mockRejectedValue(new Error("SMTP unavailable"));
    await requestLink("known@example.com");
    expect(logAudit).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalledWith(
      { err: expect.any(Error) },
      "failed to send magic-link email",
    );
    expect(log.error).toHaveBeenCalledWith({ err: expect.any(Error) }, "magic link not sent");
    expect(close).toHaveBeenCalledOnce();
  });
});

describe("second factor", () => {
  it("uses TOTP without a password, as users have none", () => {
    expect(twoFactorOptions).toMatchObject({ allowPasswordless: true });
    expect(options.plugins?.map((p) => p.id)).toContain("two-factor");
  });

  it("names the service in the authenticator app the way users know it", () => {
    expect(twoFactorOptions).toMatchObject({ issuer: "Verhandlungstermin-Finder" });
  });

  it("switches off every HTTP endpoint of the plugin, so a magic link alone cannot change it", () => {
    expect(options.disabledPaths).toEqual([
      "/two-factor/enable",
      "/two-factor/disable",
      "/two-factor/verify-totp",
    ]);
  });
});

describe("self sign-up", () => {
  const before = options.databaseHooks!.user!.create!.before!;
  const after = options.databaseHooks!.user!.create!.after!;

  beforeEach(() => vi.clearAllMocks());

  it("creates an account with the self sign-up role for a domain with a court", async () => {
    signupCourtOf.mockResolvedValue("B2402");
    const result = await before({ email: " Person.A@Example.com ", name: "" } as never, null);
    expect(signupCourtOf).toHaveBeenCalledWith({ name: "db" }, "person.a@example.com");
    expect(result).toMatchObject({
      data: {
        email: "person.a@example.com",
        name: "person.a",
        roles: "{richter}",
        court_code: "B2402",
      },
    });
  });

  it("keeps a name that was provided", async () => {
    signupCourtOf.mockResolvedValue("B2402");
    const result = await before({ email: "person@example.com", name: "Person A" } as never, null);
    expect(result).toMatchObject({ data: { name: "Person A" } });
  });

  it("refuses to create an account for a domain that is not allowed or has no court", async () => {
    signupCourtOf.mockResolvedValue(null);
    expect(await before({ email: "person@example.org", name: "" } as never, null)).toBe(false);
  });

  it("records the new user with the court of the domain", async () => {
    await after({ id: "u1", email: "person.a@example.com", court_code: "B2402" } as never, null);
    expect(logAudit).toHaveBeenCalledWith("user.created", {
      actorId: "u1",
      userId: "u1",
      selfSignup: true,
      courtCode: "B2402",
    });
  });
});

describe("sign-in and sign-out", () => {
  const created = options.databaseHooks!.session!.create!.after!;
  const deleted = options.databaseHooks!.session!.delete!.after!;
  const session = { id: "s1", userId: "u1", token: "secret-token" } as never;

  beforeEach(() => vi.clearAllMocks());

  it("records a sign-in when a session is created, without its token", async () => {
    await created(session, null);
    expect(logAudit).toHaveBeenCalledWith("auth.signed-in", { actorId: "u1" });
    expect(allLogged(log, logAudit)).not.toContain("secret-token");
  });

  it("does not take the session the two-factor plugin replaces for a sign-in", async () => {
    await created(session, { path: "/two-factor/verify-totp" } as never);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it("records a sign-out when the sign-out endpoint deletes the session", async () => {
    await deleted(session, { path: "/sign-out" } as never);
    expect(logAudit).toHaveBeenCalledWith("auth.signed-out", { actorId: "u1" });
  });

  it("does not take an expired session that is cleaned up for a sign-out", async () => {
    await deleted(session, { path: "/get-session" } as never);
    await deleted(session, null);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

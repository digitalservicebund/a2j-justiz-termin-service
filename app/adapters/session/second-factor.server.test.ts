// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type SentQuery } from "~tests/fake-db";

import { logAudit } from "../../lib/infra/logging.ts";
import { enrolmentUri, sessionTokenFrom, verifyCode } from "./second-factor.server.ts";

const { enableTwoFactor, getTOTPURI, verifyTOTP } = vi.hoisted(() => ({
  enableTwoFactor: vi.fn(),
  getTOTPURI: vi.fn(),
  verifyTOTP: vi.fn(),
}));

vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());
vi.mock("../../lib/auth/auth.server.ts", () => ({
  getAuth: () => ({ api: { enableTwoFactor, getTOTPURI, verifyTOTP } }),
}));

const request = new Request("http://localhost/admin/zwei-faktor", {
  headers: { cookie: "jts.session_token=abc" },
});

// Better Auth's error for a wrong code.
const invalidCode = Object.assign(new Error("Invalid code"), { body: { code: "INVALID_CODE" } });

function accepted(token = "session-token", cookies: string[] = []) {
  const headers = new Headers();
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return { headers, response: { token, user: {} } };
}

// A database whose two-factor row and update answers come from the arguments.
function database(
  factor: { lockedUntil: Date | null; verified: boolean | null } | undefined,
  lockedAfterFailure: Date | null = null,
) {
  return fakeDb((query: SentQuery) => {
    if (query.sql.startsWith('select "lockedUntil"')) return { rows: factor ? [factor] : [] };
    if (query.sql.startsWith('update "twoFactor" set "failedVerificationCount" = coalesce')) {
      return { rows: [{ lockedUntil: lockedAfterFailure }] };
    }
    return {};
  });
}

beforeEach(() => vi.clearAllMocks());

describe("enrolmentUri", () => {
  const uri = "otpauth://totp/Justiz%20Termin%20Service:person.a%40example.com?secret=X";

  it("creates a secret for an administrator without one", async () => {
    enableTwoFactor.mockResolvedValue({ totpURI: uri });
    const { db } = fakeDb(() => ({ rows: [] }));
    expect(await enrolmentUri(db, request, "user-1")).toBe(uri);
    expect(enableTwoFactor).toHaveBeenCalledWith({
      headers: request.headers,
      body: { method: "totp" },
    });
    expect(getTOTPURI).not.toHaveBeenCalled();
  });

  it("shows the same secret again while it is not confirmed", async () => {
    getTOTPURI.mockResolvedValue({ totpURI: uri });
    const { db } = fakeDb(() => ({ rows: [{ verified: false }] }));
    expect(await enrolmentUri(db, request, "user-1")).toBe(uri);
    expect(enableTwoFactor).not.toHaveBeenCalled();
  });

  it("never shows the secret of a confirmed factor", async () => {
    const { db } = fakeDb(() => ({ rows: [{ verified: true }] }));
    await expect(enrolmentUri(db, request, "user-1")).rejects.toThrow("already confirmed");
    expect(getTOTPURI).not.toHaveBeenCalled();
    expect(enableTwoFactor).not.toHaveBeenCalled();
  });
});

describe("verifyCode", () => {
  it("marks the session the plugin answers with and passes its cookies on", async () => {
    verifyTOTP.mockResolvedValue(accepted("new-token", ["jts.session_token=new; Path=/"]));
    const { db, queries } = database({ lockedUntil: null, verified: true });
    expect(await verifyCode(db, request, "user-1", "123456")).toEqual({
      ok: true,
      setCookies: ["jts.session_token=new; Path=/"],
    });
    expect(verifyTOTP).toHaveBeenCalledWith({
      headers: request.headers,
      body: { code: "123456" },
      returnHeaders: true,
    });
    const marked = queries.find((query) => query.sql.startsWith('update "session"'))!;
    expect(marked.sql).toContain('"second_factor_verified_at" = $1');
    expect(marked.parameters).toEqual([expect.any(Date), "new-token", "user-1"]);
    const reset = queries.find((query) => query.sql.startsWith('update "twoFactor"'))!;
    expect(reset.sql).toContain('"failedVerificationCount" = $1, "lockedUntil" = $2');
    expect(logAudit).toHaveBeenCalledWith("auth.second-factor-verified", { actorId: "user-1" });
  });

  it("marks the new session when the first code makes the plugin replace it", async () => {
    verifyTOTP.mockResolvedValue(
      accepted("old-token", [
        "jts.session_token=new-token.c2lnbmF0dXJl%3D; Path=/; HttpOnly",
        "jts.session_data=; Max-Age=0",
      ]),
    );
    const { db, queries } = database({ lockedUntil: null, verified: false });
    await verifyCode(db, request, "user-1", "123456");
    const marked = queries.find((query) => query.sql.startsWith('update "session"'))!;
    expect(marked.parameters).toEqual([expect.any(Date), "new-token", "user-1"]);
  });

  it("records the first confirmed code as setting the factor up", async () => {
    verifyTOTP.mockResolvedValue(accepted());
    const { db } = database({ lockedUntil: null, verified: false });
    expect(await verifyCode(db, request, "user-1", "123456")).toMatchObject({ ok: true });
    expect(logAudit).toHaveBeenCalledWith("auth.second-factor-enrolled", { actorId: "user-1" });
  });

  it("counts a wrong code and marks nothing", async () => {
    verifyTOTP.mockRejectedValue(invalidCode);
    const { db, queries } = database({ lockedUntil: null, verified: true });
    expect(await verifyCode(db, request, "user-1", "000000")).toEqual({
      ok: false,
      reason: "invalid",
    });
    const counted = queries.find((query) => query.sql.startsWith('update "twoFactor"'))!;
    expect(counted.sql).toContain('coalesce("failedVerificationCount", 0) + 1 >= $1');
    expect(counted.parameters).toEqual([5, 15, "user-1"]);
    expect(queries.some((query) => query.sql.startsWith('update "session"'))).toBe(false);
    expect(logAudit).toHaveBeenCalledWith("auth.second-factor-failed", {
      actorId: "user-1",
      reason: "invalid",
    });
  });

  it("locks the factor when the wrong code is one too many", async () => {
    verifyTOTP.mockRejectedValue(invalidCode);
    const { db } = database({ lockedUntil: null, verified: true }, new Date(Date.now() + 60_000));
    expect(await verifyCode(db, request, "user-1", "000000")).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(logAudit).toHaveBeenCalledWith("auth.second-factor-failed", {
      actorId: "user-1",
      reason: "locked",
    });
  });

  it("does not check a code while the factor is locked, not even the right one", async () => {
    const { db } = database({ lockedUntil: new Date(Date.now() + 60_000), verified: true });
    expect(await verifyCode(db, request, "user-1", "123456")).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(verifyTOTP).not.toHaveBeenCalled();
  });

  it("checks codes again once the lock has run out", async () => {
    verifyTOTP.mockResolvedValue(accepted());
    const { db } = database({ lockedUntil: new Date(Date.now() - 1000), verified: true });
    expect(await verifyCode(db, request, "user-1", "123456")).toMatchObject({ ok: true });
  });

  it("rejects a code when the user has no factor", async () => {
    const { db } = database(undefined);
    expect(await verifyCode(db, request, "user-1", "123456")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(verifyTOTP).not.toHaveBeenCalled();
  });

  it("does not take other errors of the plugin for a wrong code", async () => {
    verifyTOTP.mockRejectedValue(new Error("database down"));
    const { db } = database({ lockedUntil: null, verified: true });
    await expect(verifyCode(db, request, "user-1", "123456")).rejects.toThrow("database down");
  });
});

describe("sessionTokenFrom", () => {
  it("reads the token from the signed session cookie, also with a prefix", () => {
    expect(sessionTokenFrom(["jts.session_token=abc.c2ln%2Bbg%3D%3D; Path=/"])).toBe("abc");
    expect(sessionTokenFrom(["__Secure-jts.session_token=abc.sig; Secure"])).toBe("abc");
  });

  it("finds nothing without a session cookie or with an emptied one", () => {
    expect(sessionTokenFrom([])).toBeUndefined();
    expect(sessionTokenFrom(["jts.session_token=; Max-Age=0", "jts.other=x.y"])).toBeUndefined();
  });
});

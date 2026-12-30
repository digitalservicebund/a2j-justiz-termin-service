// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { secondFactorState } from "~/adapters/session/second-factor-store.server";
import { enrolmentUri, verifyCode } from "~/adapters/session/second-factor.server";
import { requireAdminRole } from "~/adapters/session/session";

import { action as codeAction, loader as codeLoader } from "./second-factor";
import { codeMessages } from "./second-factor-fields";
import {
  action as setupAction,
  loader as setupLoader,
  readableSecret,
} from "./second-factor-setup";

vi.mock("~/adapters/session/session", () => ({ requireAdminRole: vi.fn() }));
vi.mock("~/adapters/session/second-factor-store.server", () => ({
  secondFactorState: vi.fn(),
}));
vi.mock("~/adapters/session/second-factor.server", () => ({
  verifyCode: vi.fn(),
  enrolmentUri: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ name: "db" }) }));

const admin = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };
const uri =
  "otpauth://totp/Verhandlungstermin-Finder:admin.a%40example.com?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&issuer=Verhandlungstermin-Finder";

const codePage = "http://localhost/admin/zwei-faktor";
const setupPage = "http://localhost/admin/zwei-faktor/einrichten";
const get = (url: string) => ({ request: new Request(url), params: {} });
const post = (url: string, code: string) => ({
  request: new Request(url, { method: "POST", body: new URLSearchParams({ code }) }),
  params: {},
});

const state = (enrolled: boolean, verified = false) =>
  vi.mocked(secondFactorState).mockResolvedValue({ enrolled, verified });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdminRole).mockResolvedValue({
    user: admin as never,
    sessionId: "session-1",
  });
  vi.mocked(enrolmentUri).mockResolvedValue(uri);
});

describe("which page of the second factor an administrator sees", () => {
  it("asks for a code when the factor is set up but this session has not proved it", async () => {
    state(true);
    expect((await callLoader(codeLoader, get(codePage))).data).toEqual({ user: admin });
    expect(secondFactorState).toHaveBeenCalledWith({ name: "db" }, "admin-1", "session-1");
    expect(await callLoader(setupLoader, get(setupPage))).toMatchObject({
      status: 302,
      location: "/admin/zwei-faktor",
    });
  });

  it("sets up a factor when there is none", async () => {
    state(false);
    expect(await callLoader(codeLoader, get(codePage))).toMatchObject({
      status: 302,
      location: "/admin/zwei-faktor/einrichten",
    });
    expect((await callLoader(setupLoader, get(setupPage))).status).toBe(200);
  });

  it("goes on to the administration once the session proved the factor", async () => {
    state(true, true);
    for (const outcome of [
      await callLoader(codeLoader, get(codePage)),
      await callLoader(setupLoader, get(setupPage)),
    ]) {
      expect(outcome).toMatchObject({ status: 302, location: "/admin" });
    }
    expect(enrolmentUri).not.toHaveBeenCalled();
  });

  it("lets only administrators in", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireAdminRole).mockRejectedValue(forbidden);
    for (const call of [
      () => callLoader(codeLoader, get(codePage)),
      () => callAction(codeAction, post(codePage, "123456")),
      () => callLoader(setupLoader, get(setupPage)),
      () => callAction(setupAction, post(setupPage, "123456")),
    ]) {
      expect(await call()).toMatchObject({ thrown: true, status: 403 });
    }
    expect(verifyCode).not.toHaveBeenCalled();
  });
});

describe("the setup page", () => {
  it("shows the QR code of the secret and the secret to type", async () => {
    state(false);
    const outcome = await callLoader(setupLoader, get(setupPage));
    expect(enrolmentUri).toHaveBeenCalledWith({ name: "db" }, expect.any(Request), "admin-1");
    expect(outcome.data).toMatchObject({
      user: admin,
      qrCode: expect.stringMatching(/^data:image\/png;base64,/),
      secret: "ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567",
    });
  });

  it("groups the secret in fours", () => {
    expect(readableSecret("otpauth://totp/x?secret=ABCDEFGHIJ")).toBe("ABCD EFGH IJ");
  });

  it("opens the administration with the cookies of the new session after the first code", async () => {
    state(false);
    vi.mocked(verifyCode).mockResolvedValue({
      ok: true,
      setCookies: ["jts.session_token=new; Path=/", "jts.session_data=; Max-Age=0"],
    });
    const outcome = await callAction(setupAction, post(setupPage, "123 456"));
    expect(verifyCode).toHaveBeenCalledWith(
      { name: "db" },
      expect.any(Request),
      "admin-1",
      "123456",
    );
    expect(outcome).toMatchObject({ status: 302, location: "/admin" });
    expect(outcome.headers.getSetCookie()).toEqual([
      "jts.session_token=new; Path=/",
      "jts.session_data=; Max-Age=0",
    ]);
  });
});

describe("the code page", () => {
  beforeEach(() => state(true));

  it("opens the administration after the right code", async () => {
    vi.mocked(verifyCode).mockResolvedValue({ ok: true, setCookies: [] });
    expect(await callAction(codeAction, post(codePage, "123456"))).toMatchObject({
      status: 302,
      location: "/admin",
    });
  });

  it("asks for six digits before it checks anything", async () => {
    for (const code of ["", "12345", "abcdef"]) {
      expect(await callAction(codeAction, post(codePage, code))).toMatchObject({
        status: 400,
        data: { error: codeMessages.invalid },
      });
    }
    expect(verifyCode).not.toHaveBeenCalled();
  });

  it("says when the code is wrong", async () => {
    vi.mocked(verifyCode).mockResolvedValue({ ok: false, reason: "invalid" });
    expect(await callAction(codeAction, post(codePage, "000000"))).toMatchObject({
      status: 400,
      data: { error: codeMessages.wrong },
    });
  });

  it("says when there were too many wrong codes", async () => {
    vi.mocked(verifyCode).mockResolvedValue({ ok: false, reason: "locked" });
    expect(await callAction(codeAction, post(codePage, "000000"))).toMatchObject({
      status: 429,
      data: { error: codeMessages.locked },
    });
  });

  it("does not check a code on the page that the administrator should not be on", async () => {
    state(false);
    expect(await callAction(codeAction, post(codePage, "123456"))).toMatchObject({
      status: 302,
      location: "/admin/zwei-faktor/einrichten",
    });
    expect(verifyCode).not.toHaveBeenCalled();
  });
});

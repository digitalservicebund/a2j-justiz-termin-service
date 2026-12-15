// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireRole } from "~/adapters/session/session";
import {
  completeSetup,
  getResponseWorkingDays,
  setResponseWorkingDays,
} from "~/adapters/users/richter.server";
import { responseWorkingDaysMessage } from "~/core/domain/response-deadline";
import type { AuthUser } from "~/core/domain/user";
import { logAudit } from "~/lib/infra/logging";

import { action, loader } from "./response";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  completeSetup: vi.fn(),
  getResponseWorkingDays: vi.fn(),
  setResponseWorkingDays: vi.fn(),
}));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "j1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const URL = "http://localhost/einrichtung/rueckmeldedatum";
const post = (werktage?: string) => ({
  request: new Request(URL, {
    method: "POST",
    body: new URLSearchParams(werktage === undefined ? {} : { werktage }),
  }),
});

describe("setup: Rückmeldedatum", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(getResponseWorkingDays).mockResolvedValue(5);
  });

  it("requires the richter role to load and to submit", async () => {
    vi.mocked(requireRole).mockRejectedValue(new Response("Forbidden", { status: 403 }));

    expect(await callLoader(loader, { request: new Request(URL) })).toMatchObject({
      thrown: true,
      status: 403,
    });
    expect(await callAction(action, post("3"))).toMatchObject({ thrown: true, status: 403 });
    expect(completeSetup).not.toHaveBeenCalled();
  });

  it("loads the number the judge has", async () => {
    vi.mocked(getResponseWorkingDays).mockResolvedValue(8);

    expect(await callLoader(loader, { request: new Request(URL) })).toMatchObject({
      data: { user: judge, responseWorkingDays: 8 },
    });
  });

  it("stores the number, finishes the setup and records both", async () => {
    const outcome = await callAction(action, post("3"));

    expect(outcome).toMatchObject({ status: 302, location: "/einrichtung/abgeschlossen" });
    expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 3);
    expect(completeSetup).toHaveBeenCalledWith({ db: true }, "j1", expect.any(Temporal.Instant));
    expect(logAudit).toHaveBeenCalledWith("response-working-days.changed", {
      actorId: "j1",
      previous: 5,
      days: 3,
    });
    expect(logAudit).toHaveBeenCalledWith("setup.completed", { actorId: "j1" });
  });

  it("keeps the number the judge has when the field is empty", async () => {
    for (const value of [undefined, "", "  "]) {
      expect(await callAction(action, post(value))).toMatchObject({
        status: 302,
        location: "/einrichtung/abgeschlossen",
      });
    }
    expect(setResponseWorkingDays).not.toHaveBeenCalled();
    expect(completeSetup).toHaveBeenCalledTimes(3);
  });

  it.each(["61", "-1", "drei"])("rejects %j and does not finish the setup", async (value) => {
    expect(await callAction(action, post(value))).toMatchObject({
      thrown: false,
      status: 400,
      data: { responseWorkingDays: { value, problem: responseWorkingDaysMessage } },
    });
    expect(setResponseWorkingDays).not.toHaveBeenCalled();
    expect(completeSetup).not.toHaveBeenCalled();
  });
});

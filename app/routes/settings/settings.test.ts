// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireRole } from "~/adapters/session/session";
import { listPilotFeatures, setPilotFeatures } from "~/adapters/users/pilot-features.server";
import { getDefaultCourt, setDefaultCourt } from "~/adapters/users/richter.server";
import { deleteSitzungstag, listSitzungstage } from "~/adapters/users/sitzungstage.server";
import type { AuthUser } from "~/core/domain/user";
import { logAudit } from "~/lib/infra/logging";

import { action, loader } from "./settings";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  getDefaultCourt: vi.fn(),
  setDefaultCourt: vi.fn(),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  deleteSitzungstag: vi.fn(),
}));
vi.mock("~/adapters/users/pilot-features.server", () => ({
  listPilotFeatures: vi.fn(),
  setPilotFeatures: vi.fn(),
}));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "j1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const get = () => ({ request: new Request("http://localhost/einstellungen") });
const post = (body: Record<string, string> | Array<[string, string]>) => ({
  request: new Request("http://localhost/einstellungen", {
    method: "POST",
    body: new URLSearchParams(body),
  }),
});

describe("settings route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
    vi.mocked(getDefaultCourt).mockResolvedValue(null);
    vi.mocked(listPilotFeatures).mockResolvedValue([]);
  });

  it("requires the richter role to load and to submit", async () => {
    vi.mocked(requireRole).mockRejectedValue(new Response("Forbidden", { status: 403 }));

    expect(await callLoader(loader, get())).toMatchObject({ thrown: true, status: 403 });
    expect(await callAction(action, post({ intent: "delete:s1" }))).toMatchObject({
      thrown: true,
      status: 403,
    });
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), "richter");
    expect(deleteSitzungstag).not.toHaveBeenCalled();
  });

  it("lists the judge's Sitzungstage with weekday and times", async () => {
    vi.mocked(listSitzungstage).mockResolvedValue([
      { id: "s1", weekday: 2, start: 10 * 60, end: 17 * 60 },
      { id: "s2", weekday: 4, start: 9 * 60, end: 16 * 60 },
    ]);

    const outcome = await callLoader(loader, get());

    expect(outcome).toMatchObject({
      thrown: false,
      data: {
        user: judge,
        rows: [
          { id: "s1", weekday: "Dienstag", times: "10:00 bis 17:00" },
          { id: "s2", weekday: "Donnerstag", times: "09:00 bis 16:00" },
        ],
      },
    });
    expect(listSitzungstage).toHaveBeenCalledWith({ db: true }, "j1");
  });

  it("loads the judge's default court and the courts to pick from", async () => {
    vi.mocked(getDefaultCourt).mockResolvedValue("B2402");

    const outcome = await callLoader(loader, get());

    expect(outcome).toMatchObject({ thrown: false, data: { defaultCourt: "B2402", saved: false } });
    expect(getDefaultCourt).toHaveBeenCalledWith({ db: true }, "j1");
  });

  it("saves the default court and says so on the page", async () => {
    const outcome = await callAction(action, post({ intent: "court", courtCode: "B2402" }));

    expect(outcome).toMatchObject({ status: 302, location: "/einstellungen?gespeichert" });
    expect(setDefaultCourt).toHaveBeenCalledWith({ db: true }, "j1", "B2402");
    const after = await callLoader(loader, {
      request: new Request("http://localhost/einstellungen?gespeichert"),
    });
    expect(after).toMatchObject({ data: { saved: true } });
  });

  it("clears the default court with the empty option", async () => {
    await callAction(action, post({ intent: "court", courtCode: "" }));

    expect(setDefaultCourt).toHaveBeenCalledWith({ db: true }, "j1", null);
  });

  it.each([
    ["an unknown code", "Q0000"],
    ["a Staatsanwaltschaft", "A1000S"],
  ])("rejects %s as the default court", async (_, courtCode) => {
    const outcome = await callAction(action, post({ intent: "court", courtCode }));

    expect(outcome).toMatchObject({
      status: 400,
      data: { courtCode, error: "Wählen Sie ein Gericht aus der Liste aus." },
    });
    expect(setDefaultCourt).not.toHaveBeenCalled();
  });

  it("deletes a Sitzungstag of the judge and shows the list again", async () => {
    const outcome = await callAction(action, post({ intent: "delete:s1" }));

    expect(outcome).toMatchObject({ status: 302, location: "/einstellungen" });
    expect(deleteSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", "s1");
  });

  it("answers 404 when the judge has no Sitzungstag with that id", async () => {
    vi.mocked(deleteSitzungstag).mockResolvedValue(false);

    expect(await callAction(action, post({ intent: "delete:other" }))).toMatchObject({
      thrown: true,
      status: 404,
    });
  });

  it.each<Record<string, string>>([
    {},
    { intent: "delete:" },
    { intent: "edit:s1" },
    { intent: "s1" },
  ])("answers 400 to a submit no button can send: %j", async (body) => {
    expect(await callAction(action, post(body))).toMatchObject({ thrown: true, status: 400 });
    expect(deleteSitzungstag).not.toHaveBeenCalled();
  });

  describe("pilot features", () => {
    it("loads the features the judge switched on", async () => {
      vi.mocked(listPilotFeatures).mockResolvedValue(["native-date-time"]);

      const outcome = await callLoader(loader, get());

      expect(outcome).toMatchObject({
        data: { pilotFeatures: ["native-date-time"], pilotSaved: false },
      });
      expect(listPilotFeatures).toHaveBeenCalledWith({ db: true }, "j1");
    });

    it("switches on the checked features, records the change and says so on the page", async () => {
      const outcome = await callAction(
        action,
        post([
          ["intent", "pilot"],
          ["pilotfunktion", "native-date-time"],
        ]),
      );

      expect(outcome).toMatchObject({
        status: 302,
        location: "/einstellungen?pilotfunktionen-gespeichert",
      });
      expect(setPilotFeatures).toHaveBeenCalledWith({ db: true }, "j1", ["native-date-time"]);
      expect(logAudit).toHaveBeenCalledWith("pilot-feature.changed", {
        actorId: "j1",
        feature: "native-date-time",
        enabled: true,
      });
      const after = await callLoader(loader, {
        request: new Request("http://localhost/einstellungen?pilotfunktionen-gespeichert"),
      });
      expect(after).toMatchObject({ data: { pilotSaved: true, saved: false } });
    });

    it("switches off the features that are not checked", async () => {
      vi.mocked(listPilotFeatures).mockResolvedValue(["native-date-time"]);

      await callAction(action, post({ intent: "pilot" }));

      expect(setPilotFeatures).toHaveBeenCalledWith({ db: true }, "j1", []);
      expect(logAudit).toHaveBeenCalledWith("pilot-feature.changed", {
        actorId: "j1",
        feature: "native-date-time",
        enabled: false,
      });
    });

    it("records nothing when no feature changed", async () => {
      vi.mocked(listPilotFeatures).mockResolvedValue(["native-date-time"]);

      await callAction(
        action,
        post([
          ["intent", "pilot"],
          ["pilotfunktion", "native-date-time"],
        ]),
      );

      expect(setPilotFeatures).toHaveBeenCalledWith({ db: true }, "j1", ["native-date-time"]);
      expect(logAudit).not.toHaveBeenCalled();
    });

    it("answers 400 to a feature that does not exist", async () => {
      const outcome = await callAction(
        action,
        post([
          ["intent", "pilot"],
          ["pilotfunktion", "native-date-time"],
          ["pilotfunktion", "time-travel"],
        ]),
      );

      expect(outcome).toMatchObject({ thrown: true, status: 400 });
      expect(setPilotFeatures).not.toHaveBeenCalled();
      expect(logAudit).not.toHaveBeenCalled();
    });
  });
});

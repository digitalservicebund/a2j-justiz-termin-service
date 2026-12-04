// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireRole } from "~/adapters/session/session";
import { listPilotFeatures, setPilotFeatures } from "~/adapters/users/pilot-features.server";
import {
  getCourt,
  getNotificationSettings,
  setNotificationSettings,
} from "~/adapters/users/richter.server";
import { deleteSitzungstag, listSitzungstage } from "~/adapters/users/sitzungstage.server";
import type { AuthUser } from "~/core/domain/user";
import { logAudit } from "~/lib/infra/logging";

import { action, loader } from "./settings";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  getCourt: vi.fn(),
  getNotificationSettings: vi.fn(),
  setNotificationSettings: vi.fn(),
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

const save = (...checked: string[]) =>
  callAction(
    action,
    post([
      ["intent", "notifications"],
      ...checked.map((value): [string, string] => ["benachrichtigung", value]),
    ]),
  );

describe("settings route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
    vi.mocked(getCourt).mockResolvedValue(null);
    vi.mocked(listPilotFeatures).mockResolvedValue([]);
    vi.mocked(getNotificationSettings).mockResolvedValue({
      onFinished: true,
      onEachAnswer: false,
    });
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

  it("names the court the administration assigned to the judge", async () => {
    vi.mocked(getCourt).mockResolvedValue("B2402");

    const outcome = await callLoader(loader, get());

    expect(outcome).toMatchObject({
      thrown: false,
      data: { court: "Amtsgericht Biberach an der Riß" },
    });
    expect(getCourt).toHaveBeenCalledWith({ db: true }, "j1");
  });

  it("has no court for a judge without one", async () => {
    expect(await callLoader(loader, get())).toMatchObject({ data: { court: null } });
  });

  it("no longer lets the judge change the court", async () => {
    expect(await callAction(action, post({ intent: "court", courtCode: "B2402" }))).toMatchObject({
      thrown: true,
      status: 400,
    });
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
      expect(after).toMatchObject({ data: { pilotSaved: true } });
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

  describe("e-mail notifications", () => {
    it("loads the judge's settings", async () => {
      vi.mocked(getNotificationSettings).mockResolvedValue({
        onFinished: false,
        onEachAnswer: true,
      });

      const outcome = await callLoader(loader, get());

      expect(outcome).toMatchObject({
        data: {
          notifications: { onFinished: false, onEachAnswer: true },
          notificationsSaved: false,
        },
      });
      expect(getNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1");
    });

    it("stores the checked e-mails, records each change and says so on the page", async () => {
      const outcome = await save("jede-antwort");

      expect(outcome).toMatchObject({
        status: 302,
        location: "/einstellungen?benachrichtigungen-gespeichert",
      });
      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: false,
        onEachAnswer: true,
      });
      expect(logAudit).toHaveBeenCalledTimes(2);
      expect(logAudit).toHaveBeenCalledWith("notification-setting.changed", {
        actorId: "j1",
        setting: "on-finished",
        previous: true,
        enabled: false,
      });
      expect(logAudit).toHaveBeenCalledWith("notification-setting.changed", {
        actorId: "j1",
        setting: "on-each-answer",
        previous: false,
        enabled: true,
      });
      const after = await callLoader(loader, {
        request: new Request("http://localhost/einstellungen?benachrichtigungen-gespeichert"),
      });
      expect(after).toMatchObject({ data: { notificationsSaved: true } });
    });

    it("lets the judge switch both off", async () => {
      await save();

      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: false,
        onEachAnswer: false,
      });
      expect(logAudit).toHaveBeenCalledOnce();
      expect(logAudit).toHaveBeenCalledWith("notification-setting.changed", {
        actorId: "j1",
        setting: "on-finished",
        previous: true,
        enabled: false,
      });
    });

    it("records nothing when no setting changed", async () => {
      await save("abgeschlossen");

      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: true,
        onEachAnswer: false,
      });
      expect(logAudit).not.toHaveBeenCalled();
    });

    it("answers 400 to an e-mail that does not exist", async () => {
      expect(await save("abgeschlossen", "jede-stunde")).toMatchObject({
        thrown: true,
        status: 400,
      });
      expect(setNotificationSettings).not.toHaveBeenCalled();
      expect(logAudit).not.toHaveBeenCalled();
    });

    it("requires the richter role to save", async () => {
      vi.mocked(requireRole).mockRejectedValue(new Response("Forbidden", { status: 403 }));

      expect(await save("abgeschlossen")).toMatchObject({ thrown: true, status: 403 });
      expect(setNotificationSettings).not.toHaveBeenCalled();
    });
  });
});

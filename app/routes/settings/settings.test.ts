// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireRole } from "~/adapters/session/session";
import {
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
  setResponseWorkingDays,
} from "~/adapters/users/richter.server";
import {
  deleteSitzungstag,
  getHearingHours,
  listSitzungstage,
  setHearingHours,
} from "~/adapters/users/sitzungstage.server";
import type { AuthUser } from "~/core/domain/user";
import { logAudit } from "~/lib/infra/logging";

import { messages } from "./schema";
import { action, loader } from "./settings";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/richter.server", () => ({
  getNotificationSettings: vi.fn(),
  setNotificationSettings: vi.fn(),
  getResponseWorkingDays: vi.fn(),
  setResponseWorkingDays: vi.fn(),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  deleteSitzungstag: vi.fn(),
  getHearingHours: vi.fn(),
  setHearingHours: vi.fn(),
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

const saveHours = (body: Record<string, string>) =>
  callAction(action, post({ intent: "verhandlungszeiten", ...body }));

const saveDays = (werktage: string) =>
  callAction(action, post({ intent: "rueckmeldung", werktage }));

describe("settings route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
    vi.mocked(getHearingHours).mockResolvedValue(null);
    vi.mocked(getNotificationSettings).mockResolvedValue({
      onFinished: true,
      onEachAnswer: false,
      onDeadlineReached: true,
    });
    vi.mocked(getResponseWorkingDays).mockResolvedValue(3);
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

  it("lists the judge's Sitzungstage with weekday and Abweichende Verhandlungszeiten", async () => {
    vi.mocked(listSitzungstage).mockResolvedValue([
      { id: "s1", weekday: 2, hours: null },
      {
        id: "s2",
        weekday: 4,
        hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("16:00") },
      },
    ]);

    const outcome = await callLoader(loader, get());

    expect(outcome).toMatchObject({
      thrown: false,
      data: {
        user: judge,
        rows: [
          { id: "s1", weekday: "Dienstag", hours: null },
          { id: "s2", weekday: "Donnerstag", hours: "09:00 bis 16:00" },
        ],
      },
    });
    expect(listSitzungstage).toHaveBeenCalledWith({ db: true }, "j1");
  });

  describe("Verhandlungszeiten", () => {
    it("loads the judge's general Verhandlungszeiten into the fields", async () => {
      vi.mocked(getHearingHours).mockResolvedValue({
        start: Temporal.PlainTime.from("08:30"),
        end: Temporal.PlainTime.from("16:00"),
      });

      expect(await callLoader(loader, get())).toMatchObject({
        data: {
          hours: { startHour: "08", startMinute: "30", endHour: "16", endMinute: "00" },
          hoursSaved: false,
        },
      });
      expect(getHearingHours).toHaveBeenCalledWith({ db: true }, "j1");
    });

    it("leaves the fields empty without Verhandlungszeiten", async () => {
      expect(await callLoader(loader, get())).toMatchObject({
        data: { hours: { startHour: "", startMinute: "", endHour: "", endMinute: "" } },
      });
    });

    it("stores them and says so on the page", async () => {
      const outcome = await saveHours({
        startHour: "08",
        startMinute: "30",
        endHour: "16",
        endMinute: "00",
      });

      expect(outcome).toMatchObject({
        status: 302,
        location: "/einstellungen?verhandlungszeiten-gespeichert",
      });
      expect(setHearingHours).toHaveBeenCalledWith({ db: true }, "j1", {
        start: Temporal.PlainTime.from("08:30"),
        end: Temporal.PlainTime.from("16:00"),
      });
      const after = await callLoader(loader, {
        request: new Request("http://localhost/einstellungen?verhandlungszeiten-gespeichert"),
      });
      expect(after).toMatchObject({ data: { hoursSaved: true } });
    });

    it("removes them when the fields are empty", async () => {
      await saveHours({});

      expect(setHearingHours).toHaveBeenCalledWith({ db: true }, "j1", null);
    });

    it("rejects an end before the start and keeps what was typed", async () => {
      const typed = { startHour: "16", startMinute: "00", endHour: "08", endMinute: "00" };

      expect(await saveHours(typed)).toMatchObject({
        thrown: false,
        status: 400,
        data: { hours: { values: typed, errors: { range: messages.range } } },
      });
      expect(setHearingHours).not.toHaveBeenCalled();
    });
  });

  it("does not load the court, which the page no longer shows", async () => {
    const outcome = await callLoader(loader, get());

    expect(outcome).toMatchObject({ thrown: false });
    expect(outcome.data).not.toHaveProperty("court");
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

  it("no longer takes pilot features from the settings", async () => {
    expect(
      await callAction(
        action,
        post([
          ["intent", "pilot"],
          ["pilotfunktion", "native-date-time"],
        ]),
      ),
    ).toMatchObject({ thrown: true, status: 400 });
    expect(logAudit).not.toHaveBeenCalled();
  });

  describe("e-mail notifications", () => {
    it("loads the judge's settings", async () => {
      vi.mocked(getNotificationSettings).mockResolvedValue({
        onFinished: false,
        onEachAnswer: true,
        onDeadlineReached: false,
      });

      const outcome = await callLoader(loader, get());

      expect(outcome).toMatchObject({
        data: {
          notifications: { onFinished: false, onEachAnswer: true, onDeadlineReached: false },
          notificationsSaved: false,
        },
      });
      expect(getNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1");
    });

    it("stores the checked e-mails, records each change and says so on the page", async () => {
      const outcome = await save("jede-antwort", "rueckmeldedatum-erreicht");

      expect(outcome).toMatchObject({
        status: 302,
        location: "/einstellungen?benachrichtigungen-gespeichert",
      });
      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: false,
        onEachAnswer: true,
        onDeadlineReached: true,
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

    it("lets the judge switch all off", async () => {
      await save();

      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: false,
        onEachAnswer: false,
        onDeadlineReached: false,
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
        setting: "on-deadline-reached",
        previous: true,
        enabled: false,
      });
    });

    it("stores the e-mail for the reached Rückmeldedatum on its own value", async () => {
      vi.mocked(getNotificationSettings).mockResolvedValue({
        onFinished: false,
        onEachAnswer: false,
        onDeadlineReached: false,
      });

      await save("rueckmeldedatum-erreicht");

      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: false,
        onEachAnswer: false,
        onDeadlineReached: true,
      });
      expect(logAudit).toHaveBeenCalledOnce();
      expect(logAudit).toHaveBeenCalledWith("notification-setting.changed", {
        actorId: "j1",
        setting: "on-deadline-reached",
        previous: false,
        enabled: true,
      });
    });

    it("records nothing when no setting changed", async () => {
      await save("abgeschlossen", "rueckmeldedatum-erreicht");

      expect(setNotificationSettings).toHaveBeenCalledWith({ db: true }, "j1", {
        onFinished: true,
        onEachAnswer: false,
        onDeadlineReached: true,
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
  describe("working days until the Rückmeldedatum", () => {
    it("loads the number the judge chose", async () => {
      vi.mocked(getResponseWorkingDays).mockResolvedValue(8);

      expect(await callLoader(loader, get())).toMatchObject({
        data: { responseWorkingDays: 8, responseWorkingDaysSaved: false },
      });
      expect(getResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1");
    });

    it("says on the page that it was saved", async () => {
      const after = await callLoader(loader, {
        request: new Request("http://localhost/einstellungen?rueckmeldung-gespeichert"),
      });
      expect(after).toMatchObject({ data: { responseWorkingDaysSaved: true } });
    });

    it("stores the number, records the change and redirects", async () => {
      const outcome = await saveDays("7");

      expect(outcome).toMatchObject({
        status: 302,
        location: "/einstellungen?rueckmeldung-gespeichert",
      });
      expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 7);
      expect(logAudit).toHaveBeenCalledWith("response-working-days.changed", {
        actorId: "j1",
        previous: 3,
        days: 7,
      });
    });

    it.each(["1", "60", " 12 "])("accepts %j", async (value) => {
      expect(await saveDays(value)).toMatchObject({ status: 302 });
      expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", Number(value));
    });

    it("records nothing when the number did not change", async () => {
      await saveDays("3");

      expect(setResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "j1", 3);
      expect(logAudit).not.toHaveBeenCalled();
    });

    it.each(["0", "-1", "61", "5.5", "", "abc", "1000"])(
      "answers 400 with the input and the problem for %j",
      async (value) => {
        expect(await saveDays(value)).toMatchObject({
          status: 400,
          data: {
            responseWorkingDays: {
              value,
              problem: "Bitte geben Sie eine Zahl zwischen 1 und 60 ein.",
            },
          },
        });
        expect(setResponseWorkingDays).not.toHaveBeenCalled();
        expect(logAudit).not.toHaveBeenCalled();
      },
    );

    it("answers 400 when the field is missing", async () => {
      expect(await callAction(action, post({ intent: "rueckmeldung" }))).toMatchObject({
        status: 400,
        data: { responseWorkingDays: { value: "" } },
      });
      expect(setResponseWorkingDays).not.toHaveBeenCalled();
    });

    it("requires the richter role", async () => {
      vi.mocked(requireRole).mockRejectedValue(new Response("Forbidden", { status: 403 }));

      expect(await saveDays("5")).toMatchObject({ thrown: true, status: 403 });
      expect(setResponseWorkingDays).not.toHaveBeenCalled();
    });
  });
});

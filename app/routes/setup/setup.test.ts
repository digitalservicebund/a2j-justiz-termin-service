// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { requireRole } from "~/adapters/session/session";
import {
  deleteSitzungstag,
  getHearingHours,
  listSitzungstage,
  setHearingHours,
} from "~/adapters/users/sitzungstage.server";
import type { AuthUser } from "~/core/domain/user";
import { messages } from "~/routes/settings/schema";

import { action, loader } from "./setup";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  listSitzungstage: vi.fn(),
  deleteSitzungstag: vi.fn(),
  getHearingHours: vi.fn(),
  setHearingHours: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "j1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const URL = "http://localhost/einrichtung";
const post = (body: Record<string, string>) => ({
  request: new Request(URL, { method: "POST", body: new URLSearchParams(body) }),
});
const empty = { startHour: "", startMinute: "", endHour: "", endMinute: "" };

describe("setup: Verhandlungszeiten und Sitzungstage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(listSitzungstage).mockResolvedValue([
      {
        id: "s1",
        weekday: 4,
        hours: { start: Temporal.PlainTime.from("10:00"), end: Temporal.PlainTime.from("15:30") },
      },
    ]);
    vi.mocked(getHearingHours).mockResolvedValue(null);
    vi.mocked(deleteSitzungstag).mockResolvedValue(true);
  });

  it("requires the richter role to load and to submit", async () => {
    vi.mocked(requireRole).mockRejectedValue(new Response("Forbidden", { status: 403 }));

    expect(await callLoader(loader, { request: new Request(URL) })).toMatchObject({
      thrown: true,
      status: 403,
    });
    expect(await callAction(action, post({ intent: "weiter", ...empty }))).toMatchObject({
      thrown: true,
      status: 403,
    });
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), "richter");
    expect(setHearingHours).not.toHaveBeenCalled();
  });

  it("loads the saved hours and the Sitzungstage", async () => {
    vi.mocked(getHearingHours).mockResolvedValue({
      start: Temporal.PlainTime.from("08:30"),
      end: Temporal.PlainTime.from("17:00"),
    });

    expect(await callLoader(loader, { request: new Request(URL) })).toMatchObject({
      data: {
        user: judge,
        hours: { startHour: "08", startMinute: "30", endHour: "17", endMinute: "00" },
        rows: [{ id: "s1", weekday: "Donnerstag", hours: "10:00 bis 15:30" }],
      },
    });
  });

  it("goes on with empty fields and stores no hours", async () => {
    expect(await callAction(action, post({ intent: "weiter", ...empty }))).toMatchObject({
      status: 302,
      location: "/einrichtung/rueckmeldedatum",
    });
    expect(setHearingHours).toHaveBeenCalledWith({ db: true }, "j1", null);
  });

  it("stores the hours and goes on", async () => {
    const outcome = await callAction(
      action,
      post({ intent: "weiter", startHour: "8", startMinute: "30", endHour: "17", endMinute: "00" }),
    );

    expect(outcome).toMatchObject({ status: 302, location: "/einrichtung/rueckmeldedatum" });
    expect(setHearingHours).toHaveBeenCalledWith({ db: true }, "j1", {
      start: Temporal.PlainTime.from("08:30"),
      end: Temporal.PlainTime.from("17:00"),
    });
  });

  it("stays on the page with the problem and what was typed", async () => {
    const typed = { ...empty, startHour: "8", startMinute: "30" };

    expect(await callAction(action, post({ intent: "weiter", ...typed }))).toMatchObject({
      thrown: false,
      status: 400,
      data: { hours: { values: typed, errors: { end: messages.end } } },
    });
    expect(setHearingHours).not.toHaveBeenCalled();
  });

  it("deletes a Sitzungstag and shows the page again", async () => {
    expect(await callAction(action, post({ intent: "delete:s1" }))).toMatchObject({
      status: 302,
      location: "/einrichtung",
    });
    expect(deleteSitzungstag).toHaveBeenCalledWith({ db: true }, "j1", "s1");
    expect(setHearingHours).not.toHaveBeenCalled();
  });

  it("answers 404 when the judge has no Sitzungstag with that id", async () => {
    vi.mocked(deleteSitzungstag).mockResolvedValue(false);

    expect(await callAction(action, post({ intent: "delete:other" }))).toMatchObject({
      thrown: true,
      status: 404,
    });
  });

  it.each<Record<string, string>>([{}, { intent: "delete:" }, { intent: "speichern" }])(
    "answers 400 to a submit no button can send: %j",
    async (body) => {
      expect(await callAction(action, post(body))).toMatchObject({ thrown: true, status: 400 });
      expect(deleteSitzungstag).not.toHaveBeenCalled();
      expect(setHearingHours).not.toHaveBeenCalled();
    },
  );
});

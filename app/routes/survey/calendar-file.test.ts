// @vitest-environment node
import ICAL from "ical.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import {
  findSurvey,
  getSavedAnswer,
  type SavedAnswer,
  type Survey,
} from "~/adapters/appointments/survey.server";

import { loader } from "./calendar-file";

vi.mock("~/adapters/appointments/survey.server", () => ({
  findSurvey: vi.fn(),
  getSavedAnswer: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const params = { token: "t1" };
const url = "http://localhost:3000/anfrage/t1/terminblocker.ics";
const download = (search = "?teilnehmer=p1") =>
  loader({ request: new Request(`${url}${search}`), params });

const survey: Survey = {
  appointmentId: "a1",
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  // A Monday.
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
  minDurationMinutes: null,
  answered: true,
  universalLinkFull: false,
  slots: [],
  proposedSlots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T12:00:00Z"),
    },
    {
      id: "s2",
      start: Temporal.Instant.from("2026-09-21T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-21T09:00:00Z"),
    },
  ],
};

// The guest is available in part of s1 only, and not in s2.
const answer: SavedAnswer = {
  name: "Guest C",
  available: [
    {
      id: "s1_1789634400000_1789641600000",
      slotId: "s1",
      start: Temporal.Instant.from("2026-09-17T09:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T11:00:00Z"),
    },
  ],
};

describe("guest's calendar file route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findSurvey).mockResolvedValue(survey);
    vi.mocked(getSavedAnswer).mockResolvedValue(answer);
  });

  it("answers 404 for a wrong token, without reading any answer", async () => {
    vi.mocked(findSurvey).mockResolvedValue(undefined);

    const outcome = await callLoader(loader, {
      request: new Request(`${url}?teilnehmer=p1`),
      params: { token: "wrong" },
    });

    expect(outcome).toMatchObject({ thrown: true, status: 404 });
    expect(findSurvey).toHaveBeenCalledWith({ db: true }, "wrong");
    expect(getSavedAnswer).not.toHaveBeenCalled();
  });

  it("answers 404 without a participant", async () => {
    const outcome = await callLoader(loader, { request: new Request(url), params });

    expect(outcome).toMatchObject({ thrown: true, status: 404 });
    expect(getSavedAnswer).not.toHaveBeenCalled();
  });

  it("answers 404 for a participant of another survey or one who has not answered", async () => {
    vi.mocked(getSavedAnswer).mockResolvedValue(undefined);

    const outcome = await callLoader(loader, {
      request: new Request(`${url}?teilnehmer=other`),
      params,
    });

    expect(outcome).toMatchObject({ thrown: true, status: 404 });
    // The participant is looked up within the survey of the token.
    expect(getSavedAnswer).toHaveBeenCalledWith({ db: true }, "a1", "other");
  });

  it("downloads only the windows the guest is available in, as tentative blockers", async () => {
    const response = await download();

    expect(response.headers.get("Content-Type")).toBe(
      "text/calendar; charset=utf-8; method=PUBLISH",
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="terminblocker.ics"',
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const events = new ICAL.Component(ICAL.parse(await response.text())).getAllSubcomponents(
      "vevent",
    );
    expect(events).toHaveLength(1);
    const event = new ICAL.Event(events[0]);
    expect(event.startDate.toJSDate()).toEqual(new Date("2026-09-17T09:00:00Z"));
    expect(event.endDate.toJSDate()).toEqual(new Date("2026-09-17T11:00:00Z"));
    expect(event.summary).toBe("Terminblocker: Verhandlung 574 C 65412/26");
    expect(event.location).toBe("Amtsgericht Biberach an der Riß");
    expect(events[0]!.getFirstPropertyValue("status")).toBe("TENTATIVE");
  });

  it("has no link to the judge's page and no survey link", async () => {
    const body = await (await download()).text();

    expect(body).not.toMatch(/^URL:/m);
    expect(body).not.toContain("http");
    expect(body).not.toContain("/overview");
    expect(body).not.toContain("t1");
    expect(body).not.toContain("Termin öffnen, ändern oder bestätigen");
    expect(body).not.toContain("ORGANIZER");
  });
});

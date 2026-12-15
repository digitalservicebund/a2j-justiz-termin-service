// @vitest-environment node
import ICAL from "ical.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { readFeedAppointments } from "~/adapters/appointments/calendar-feed.server";
import { requireRole } from "~/adapters/session/session";
import type { FeedAppointment } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";

import { loader } from "./calendar-file";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/calendar-feed.server", () => ({
  readFeedAppointments: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1" };
const download = () =>
  loader({ request: new Request("http://localhost:3000/overview/a1/terminanfrage.ics"), params });

const slot = (id: string, start: string, end: string) => ({
  id,
  start: Temporal.Instant.from(start),
  end: Temporal.Instant.from(end),
  responses: [],
  remaining: [{ start: Temporal.Instant.from(start), end: Temporal.Instant.from(end) }],
});

const open: FeedAppointment = {
  id: "a1",
  aktenzeichen: "574 C 65412/26",
  courtCode: null,
  calendarSequence: 3,
  confirmed: null,
  slots: [
    slot("s1", "2026-09-17T08:00:00Z", "2026-09-17T12:00:00Z"),
    slot("s2", "2026-09-21T07:00:00Z", "2026-09-21T09:00:00Z"),
  ],
};

const confirmed: FeedAppointment = {
  ...open,
  confirmed: {
    slotId: "s1",
    start: Temporal.Instant.from("2026-09-17T09:00:00Z"),
    end: Temporal.Instant.from("2026-09-17T10:30:00Z"),
  },
  slots: [open.slots[0]!],
};

const events = (body: string) =>
  new ICAL.Component(ICAL.parse(body)).getAllSubcomponents("vevent").map((event) => ({
    status: event.getFirstPropertyValue("status"),
    summary: event.getFirstPropertyValue("summary"),
    start: Temporal.Instant.fromEpochMilliseconds(
      new ICAL.Event(event).startDate.toJSDate().getTime(),
    ),
    end: Temporal.Instant.fromEpochMilliseconds(new ICAL.Event(event).endDate.toJSDate().getTime()),
  }));

describe("judge's calendar file route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("BASE_URL", "http://localhost:3000");
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(readFeedAppointments).mockResolvedValue([open]);
  });

  it("requires the richter role", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(download()).rejects.toBe(forbidden);
    expect(readFeedAppointments).not.toHaveBeenCalled();
  });

  it("answers 404 for an appointment of another judge, an unknown one, a draft or a cancelled one", async () => {
    vi.mocked(readFeedAppointments).mockResolvedValue([]);

    const outcome = await callLoader(loader, {
      request: new Request("http://localhost:3000/overview/a1/terminanfrage.ics"),
      params,
    });

    expect(outcome).toMatchObject({ thrown: true, status: 404 });
    // Only the signed-in judge's own appointment is read.
    expect(readFeedAppointments).toHaveBeenCalledWith({ db: true }, "1", "a1");
  });

  it("downloads every proposed slot of an open Terminanfrage as a tentative event", async () => {
    const response = await download();

    expect(response.headers.get("Content-Type")).toBe(
      "text/calendar; charset=utf-8; method=PUBLISH",
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="terminanfrage.ics"',
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(events(await response.text())).toEqual([
      {
        status: "TENTATIVE",
        summary: "Vorläufig: Verhandlung 574 C 65412/26",
        start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
        end: Temporal.Instant.from("2026-09-17T12:00:00Z"),
      },
      {
        status: "TENTATIVE",
        summary: "Vorläufig: Verhandlung 574 C 65412/26",
        start: Temporal.Instant.from("2026-09-21T07:00:00Z"),
        end: Temporal.Instant.from("2026-09-21T09:00:00Z"),
      },
    ]);
  });

  it("downloads only the Termin of a confirmed Terminanfrage", async () => {
    vi.mocked(readFeedAppointments).mockResolvedValue([confirmed]);

    const body = await (await download()).text();

    expect(events(body)).toEqual([
      {
        status: "CONFIRMED",
        summary: "Bestätigt: Verhandlung 574 C 65412/26",
        start: Temporal.Instant.from("2026-09-17T09:00:00Z"),
        end: Temporal.Instant.from("2026-09-17T10:30:00Z"),
      },
    ]);
    // A file is not synchronized, unlike the feed.
    expect(body).not.toContain("Zuletzt synchronisiert");
    expect(body).toContain("URL:http://localhost:3000/verhandlungstermin-finder/overview/a1");
  });
});

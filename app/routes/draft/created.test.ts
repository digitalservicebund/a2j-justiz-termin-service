// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import type { AuthUser } from "~/core/domain/user";

import { loader } from "./created";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({ listGuests: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1" };
const request = () => new Request("http://localhost:3000/overview/a1/created");

describe("create-termin created route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(listGuests).mockResolvedValue([]);
  });

  it("requires the richter role", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(loader({ request: request(), params })).rejects.toBe(forbidden);
    expect(getAppointment).not.toHaveBeenCalled();
  });

  it("lists the proposed windows in order, the Rückmeldedatum and the survey link of a published appointment", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: "tok1",
      aktenzeichen: "574 C 65412/26",
      responseDeadline: Temporal.PlainDate.from("2026-09-10"),
      // 10:00 and 14:00 Berlin time in summer are 08:00 and 12:00 UTC.
      slots: [
        {
          id: "s1",
          start: Temporal.Instant.from("2026-09-24T12:00:00Z"),
          end: Temporal.Instant.from("2026-09-24T13:00:00Z"),
        },
        {
          id: "s2",
          start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
          end: Temporal.Instant.from("2026-09-17T09:00:00Z"),
        },
      ],
    });

    const result = await loader({ request: request(), params });

    expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(result.windows.map(({ date, time }) => [date, time])).toEqual([
      ["17. September 2026, Donnerstag", "10:00 bis 11:00"],
      ["24. September 2026, Donnerstag", "14:00 bis 15:00"],
    ]);
    expect(result.responseDeadline).toBe("2026-09-10");
    expect(result.surveyUrl).toBe("http://localhost:3000/verhandlungstermin-finder/anfrage/tok1");
  });

  it("answers 404 for a published appointment without a survey token", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: null,
      aktenzeichen: "574 C 65412/26",
      slots: [],
    });

    await expect(loader({ request: request(), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("answers 404 for an unknown appointment or one of another user", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    await expect(loader({ request: request(), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("sends a draft back to its review", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "draft",
      aktenzeichen: "A 1",
      slots: [],
    });

    expect(await callLoader(loader, { request: request(), params })).toMatchObject({
      thrown: true,
      status: 302,
      location: "/overview/a1/confirm",
    });
  });

  it("counts the guests the app invited and names those whose invitation failed", async () => {
    const at = Temporal.Now.instant();
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        invitations: [{ channel: "email", at, status: "sent" }],
      },
      {
        id: "p2",
        email: null,
        safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
        name: "Person B",
        invitations: [{ channel: "erv", at, status: "pending" }],
      },
      {
        id: "p3",
        email: "person.c@example.com",
        safeId: null,
        name: "Person C",
        invitations: [{ channel: "email", at, status: "failed" }],
      },
    ]);
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: "tok1",
      aktenzeichen: "574 C 65412/26",
      slots: [],
    });

    const result = await loader({ request: request(), params });

    expect(listGuests).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(result.invited).toEqual({ email: 1, erv: 1 });
    expect(result.notSent).toEqual(["Person C"]);
    expect(result.guestsPath).toBe("/overview/a1#verfahrensbeteiligte");
  });

  it("counts no invitations when no guest was invited", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: "tok1",
      aktenzeichen: "574 C 65412/26",
      slots: [],
    });

    const result = await loader({ request: request(), params });

    expect(result.invited).toEqual({ email: 0, erv: 0 });
    expect(result.notSent).toEqual([]);
  });
});

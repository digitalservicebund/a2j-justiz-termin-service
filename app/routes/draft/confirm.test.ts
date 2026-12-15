// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import {
  getAppointment,
  nextCalendarSequence,
  publishAppointment,
} from "~/adapters/appointments/appointments.server";
import { listParticipants } from "~/adapters/appointments/participants.server";
import { requireRole } from "~/adapters/session/session";
import { isPilotFeatureEnabled } from "~/adapters/users/pilot-features.server";
import type { AuthUser } from "~/core/domain/user";
import { sendTerminCreatedEmail } from "~/lib/email/send-termin-created-email";
import { inviteAllGuests } from "~/routes/overview/invite.server";

import { action, loader } from "./confirm";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({
  getAppointment: vi.fn(),
  nextCalendarSequence: vi.fn(),
  publishAppointment: vi.fn(),
}));
vi.mock("~/adapters/appointments/participants.server", () => ({ listParticipants: vi.fn() }));
vi.mock("~/adapters/users/pilot-features.server", () => ({ isPilotFeatureEnabled: vi.fn() }));
vi.mock("~/lib/email/send-termin-created-email", () => ({ sendTerminCreatedEmail: vi.fn() }));
vi.mock("~/routes/overview/invite.server", () => ({ inviteAllGuests: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const published = {
  id: "d1",
  status: "open" as const,
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  responseDeadline: Temporal.PlainDate.from("2026-09-10"),
  slots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2026-09-17T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    },
  ],
};

// Far in the future, so the "no past dates" rule never trips these tests. 09:00 to 10:30 Berlin
// time in January is 08:00 to 09:30 UTC, which is exactly the minimum duration.
const completeDraft = {
  id: "d1",
  status: "draft" as const,
  aktenzeichen: "574 C 65412/26",
  minDurationMinutes: 90,
  courtCode: "B2402" as string | null,
  // Far in the future as well, but before the slots.
  responseDeadline: Temporal.PlainDate.from("2099-01-02") as Temporal.PlainDate | null,
  slots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2099-01-05T08:00:00Z"),
      end: Temporal.Instant.from("2099-01-05T09:30:00Z"),
    },
    {
      id: "s2",
      start: Temporal.Instant.from("2099-01-06T08:00:00Z"),
      end: Temporal.Instant.from("2099-01-06T09:30:00Z"),
    },
  ],
};

const params = { appointmentId: "d1" };
const url = "http://localhost/overview/d1/confirm";

function postRequest(intent?: string) {
  const form = new FormData();
  if (intent) form.set("intent", intent);
  return new Request(url, { method: "POST", body: form });
}

describe("create-termin confirm route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(publishAppointment).mockResolvedValue(true);
    vi.mocked(getAppointment).mockResolvedValue(published);
    vi.mocked(nextCalendarSequence).mockResolvedValue(1);
    vi.mocked(isPilotFeatureEnabled).mockResolvedValue(true);
    vi.mocked(listParticipants).mockResolvedValue([
      { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A" },
    ]);
  });

  describe("access control", () => {
    it("requires the richter role to load and to submit", async () => {
      const forbidden = new Response("Forbidden", { status: 403 });
      vi.mocked(requireRole).mockRejectedValue(forbidden);

      await expect(loader({ request: new Request(url), params })).rejects.toBe(forbidden);
      await expect(action({ request: postRequest("create"), params })).rejects.toBe(forbidden);
      expect(getAppointment).not.toHaveBeenCalled();
      expect(publishAppointment).not.toHaveBeenCalled();
    });
  });

  describe("loading", () => {
    it("reads the draft from the database for the signed-in user", async () => {
      vi.mocked(getAppointment).mockResolvedValue(completeDraft);

      const result = await loader({ request: new Request(url), params });

      expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(listParticipants).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(result.participants).toEqual([
        { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A" },
      ]);
      expect(result.court).toBe("Amtsgericht Biberach an der Riß");
      expect(result.values).toEqual({
        aktenzeichen: "574 C 65412/26",
        minDurationMinutes: 90,
        courtCode: "B2402",
        responseDeadline: "2099-01-02",
        slots: [
          {
            day: "05",
            month: "01",
            year: "2099",
            startHour: "09",
            startMinute: "00",
            endHour: "10",
            endMinute: "30",
          },
          {
            day: "06",
            month: "01",
            year: "2099",
            startHour: "09",
            startMinute: "00",
            endHour: "10",
            endMinute: "30",
          },
        ],
      });
    });

    it.each([
      ["has no Aktenzeichen yet", { aktenzeichen: " " }],
      ["has no minimum duration yet", { minDurationMinutes: null }],
      ["has no court", { courtCode: null }],
      ["has no Rückmeldedatum", { responseDeadline: null }],
      [
        "has a Rückmeldedatum in the past",
        { responseDeadline: Temporal.PlainDate.from("2020-01-02") },
      ],
      ["has a time slot that is shorter than the minimum duration", { minDurationMinutes: 91 }],
      ["has only one time slot", { slots: completeDraft.slots.slice(0, 1) }],
      ["has no time slot", { slots: [] }],
      [
        "has a time slot in the past",
        {
          slots: [
            {
              id: "old",
              start: Temporal.Instant.from("2020-01-05T08:00:00Z"),
              end: Temporal.Instant.from("2020-01-05T09:00:00Z"),
            },
            ...completeDraft.slots.slice(1),
          ],
        },
      ],
    ])("sends the user back to the form for a draft that %s", async (_name, change) => {
      vi.mocked(getAppointment).mockResolvedValue({ ...completeDraft, ...change });

      expect(await callLoader(loader, { request: new Request(url), params })).toMatchObject({
        thrown: true,
        status: 302,
        location: "/overview/new?entwurf=d1",
      });
    });

    it("reviews a draft without a minimum duration when the judge has not switched it on", async () => {
      vi.mocked(isPilotFeatureEnabled).mockResolvedValue(false);
      vi.mocked(getAppointment).mockResolvedValue({ ...completeDraft, minDurationMinutes: null });

      const result = await loader({ request: new Request(url), params });

      expect(isPilotFeatureEnabled).toHaveBeenCalledWith({ db: true }, "1", "min-duration");
      expect(result.values.minDurationMinutes).toBeNull();
    });

    it("still sends back a draft whose slot is shorter than its stored minimum duration", async () => {
      vi.mocked(isPilotFeatureEnabled).mockResolvedValue(false);
      vi.mocked(getAppointment).mockResolvedValue({ ...completeDraft, minDurationMinutes: 91 });

      expect(await callLoader(loader, { request: new Request(url), params })).toMatchObject({
        thrown: true,
        location: "/overview/new?entwurf=d1",
      });
    });

    it("answers 404 for an unknown appointment or one of another user", async () => {
      vi.mocked(getAppointment).mockResolvedValue(undefined);

      await expect(loader({ request: new Request(url), params })).rejects.toMatchObject({
        init: { status: 404 },
      });
    });

    it("redirects to the overview once the appointment is published", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "open",
        aktenzeichen: "A 1",
        slots: [],
      });

      await expect(loader({ request: new Request(url), params })).rejects.toMatchObject({
        status: 302,
      });
    });
  });

  describe("submitting", () => {
    it("goes back to the form with the saved draft", async () => {
      const response = await callAction(action, { request: postRequest("back"), params });

      expect(response).toMatchObject({ status: 302, location: "/overview/new?entwurf=d1" });
      expect(publishAppointment).not.toHaveBeenCalled();
    });

    it("publishes the draft and shows the next steps", async () => {
      vi.mocked(getAppointment).mockResolvedValue(completeDraft);
      const response = await callAction(action, { request: postRequest("create"), params });

      expect(publishAppointment).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(response).toMatchObject({ status: 302, location: "/overview/d1/created" });
    });

    it("invites every guest once the draft is published", async () => {
      vi.mocked(getAppointment).mockResolvedValue(completeDraft);

      await callAction(action, { request: postRequest("create"), params });

      expect(inviteAllGuests).toHaveBeenCalledWith("1", "d1");
      // Only a published Terminanfrage can be answered.
      expect(vi.mocked(publishAppointment).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(inviteAllGuests).mock.invocationCallOrder[0]!,
      );
    });

    it("invites no one when the draft is sent back or not published", async () => {
      vi.mocked(getAppointment).mockResolvedValue({ ...completeDraft, slots: [] });
      await callAction(action, { request: postRequest("create"), params });

      vi.mocked(getAppointment).mockResolvedValue(completeDraft);
      vi.mocked(publishAppointment).mockResolvedValue(false);
      await callAction(action, { request: postRequest("create"), params });

      await callAction(action, { request: postRequest("back"), params });

      expect(inviteAllGuests).not.toHaveBeenCalled();
    });

    it("does not publish a draft that is no longer complete, but sends it back to the form", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        ...completeDraft,
        slots: completeDraft.slots.slice(1),
      });

      const response = await callAction(action, { request: postRequest("create"), params });

      expect(response.location).toBe("/overview/new?entwurf=d1");
      expect(publishAppointment).not.toHaveBeenCalled();
      expect(sendTerminCreatedEmail).not.toHaveBeenCalled();
    });

    it("does not publish a draft whose Rückmeldedatum is missing or over, but sends it back", async () => {
      for (const responseDeadline of [null, Temporal.PlainDate.from("2020-01-02")]) {
        vi.mocked(getAppointment).mockResolvedValue({ ...completeDraft, responseDeadline });

        const response = await callAction(action, { request: postRequest("create"), params });

        expect(response.location).toBe("/overview/new?entwurf=d1");
      }
      expect(publishAppointment).not.toHaveBeenCalled();
    });

    it("publishes a draft without a minimum duration when the judge has not switched it on", async () => {
      vi.mocked(isPilotFeatureEnabled).mockResolvedValue(false);
      vi.mocked(getAppointment).mockResolvedValue({ ...completeDraft, minDurationMinutes: null });

      const response = await callAction(action, { request: postRequest("create"), params });

      expect(publishAppointment).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(response.location).toBe("/overview/d1/created");
    });

    it("answers 404 when there is no such appointment to publish", async () => {
      vi.mocked(getAppointment).mockResolvedValue(undefined);

      await expect(action({ request: postRequest("create"), params })).rejects.toMatchObject({
        init: { status: 404 },
      });
      expect(publishAppointment).not.toHaveBeenCalled();
    });

    it("e-mails the judge the published Terminanfrage with its time slots", async () => {
      await action({ request: postRequest("create"), params });

      expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(sendTerminCreatedEmail).toHaveBeenCalledWith({
        to: "judge.a@example.com",
        appointmentId: "d1",
        actorId: "1",
        aktenzeichen: "574 C 65412/26",
        court: "Amtsgericht Biberach an der Riß",
        slots: published.slots,
        sequence: 1,
      });
    });

    it("sends no e-mail when the appointment cannot be read after publishing", async () => {
      vi.mocked(nextCalendarSequence).mockResolvedValue(undefined);

      const response = await callAction(action, { request: postRequest("create"), params });

      expect(response.location).toBe("/overview/d1/created");
      expect(sendTerminCreatedEmail).not.toHaveBeenCalled();
    });

    it("answers 404 and sends no e-mail when there is no draft to publish", async () => {
      vi.mocked(publishAppointment).mockResolvedValue(false);

      await expect(action({ request: postRequest("create"), params })).rejects.toMatchObject({
        init: { status: 404 },
      });
      expect(sendTerminCreatedEmail).not.toHaveBeenCalled();
    });

    it("sends no e-mail when going back", async () => {
      await action({ request: postRequest("back"), params });
      expect(sendTerminCreatedEmail).not.toHaveBeenCalled();
    });

    it("rejects an unknown intent", async () => {
      await expect(action({ request: postRequest("delete"), params })).rejects.toMatchObject({
        init: { status: 400 },
      });
      await expect(action({ request: postRequest(), params })).rejects.toMatchObject({
        init: { status: 400 },
      });
      expect(publishAppointment).not.toHaveBeenCalled();
    });
  });
});

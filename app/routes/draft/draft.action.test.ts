// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction } from "~tests/route";

import {
  createDraftAppointment,
  deleteDraftIfEmpty,
  deleteDraftSlot,
  getAppointment,
  updateDraftDetails,
} from "~/adapters/appointments/appointments.server";
import {
  deleteDraftParticipant,
  listParticipants,
} from "~/adapters/appointments/participants.server";
import { requireRole } from "~/adapters/session/session";
import { isPilotFeatureEnabled } from "~/adapters/users/pilot-features.server";
import { getCourt, getResponseWorkingDays } from "~/adapters/users/richter.server";
import type { AuthUser } from "~/core/domain/user";

import { action, loader } from "./draft";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({
  createDraftAppointment: vi.fn(),
  deleteDraftIfEmpty: vi.fn(),
  deleteDraftSlot: vi.fn(),
  getAppointment: vi.fn(),
  updateDraftDetails: vi.fn(),
}));
vi.mock("~/adapters/appointments/participants.server", () => ({
  deleteDraftParticipant: vi.fn(),
  listParticipants: vi.fn(),
}));
vi.mock("~/adapters/users/richter.server", () => ({
  getCourt: vi.fn(),
  getResponseWorkingDays: vi.fn(),
}));
vi.mock("~/adapters/users/pilot-features.server", () => ({ isPilotFeatureEnabled: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

// 09:00 to 10:00 Berlin time in January is 08:00 to 09:00 UTC. Far in the future, so the "no
// past dates" rule never trips these tests.
const stored = (day: string) => ({
  id: `s${day}`,
  start: Temporal.Instant.from(`2099-01-${day.padStart(2, "0")}T08:00:00Z`),
  end: Temporal.Instant.from(`2099-01-${day.padStart(2, "0")}T09:00:00Z`),
});

// The Rückmeldedatum is far in the future, so the "no past dates" rule never trips these tests.
const deadlineFields = {
  responseDeadlineDay: "1",
  responseDeadlineMonth: "1",
  responseDeadlineYear: "2099",
};

function post(fields: Record<string, string>) {
  return new Request("http://localhost/overview/new", {
    method: "POST",
    body: new URLSearchParams({ ...deadlineFields, ...fields }),
  });
}

const loadPage = (url = "http://localhost/overview/new") => loader({ request: new Request(url) });
const loadDraft = () => loadPage("http://localhost/overview/new?entwurf=d1");
const draftWith = (responseDeadline: Temporal.PlainDate | null, courtCode = "B2402") =>
  vi.mocked(getAppointment).mockResolvedValue({
    id: "d1",
    status: "draft",
    aktenzeichen: "A 1",
    courtCode,
    responseDeadline,
    slots: [stored("5"), stored("6")],
  });
const submitNext = (day: string, month: string, year: string) =>
  callAction(action, {
    request: post({
      intent: "next",
      aktenzeichen: "A 1",
      minDuration: "60",
      appointmentId: "d1",
      responseDeadlineDay: day,
      responseDeadlineMonth: month,
      responseDeadlineYear: year,
    }),
  });

describe("create-termin route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(createDraftAppointment).mockResolvedValue("new-id");
    vi.mocked(updateDraftDetails).mockResolvedValue(true);
    vi.mocked(deleteDraftSlot).mockResolvedValue(true);
    vi.mocked(deleteDraftParticipant).mockResolvedValue(true);
    vi.mocked(listParticipants).mockResolvedValue([
      { id: "p1", email: "person.a@example.com", safeId: null, name: null },
      { id: "p2", email: null, safeId: null, name: "Person B" },
    ]);
    vi.mocked(getAppointment).mockResolvedValue({
      id: "d1",
      status: "draft",
      aktenzeichen: "A 1",
      courtCode: "B2402",
      slots: [stored("5"), stored("6")],
    });
    vi.mocked(getCourt).mockResolvedValue("B2402");
    vi.mocked(getResponseWorkingDays).mockResolvedValue(3);
    vi.mocked(isPilotFeatureEnabled).mockResolvedValue(true);
  });

  describe("access control", () => {
    it("requires the richter role to load the page", async () => {
      const forbidden = new Response("Forbidden", { status: 403 });
      vi.mocked(requireRole).mockRejectedValue(forbidden);
      const request = new Request("http://localhost/overview/new");

      await expect(loader({ request })).rejects.toBe(forbidden);
      expect(requireRole).toHaveBeenCalledWith(request, "richter");
    });

    it("requires the richter role before reading a submission", async () => {
      const forbidden = new Response("Forbidden", { status: 403 });
      vi.mocked(requireRole).mockRejectedValue(forbidden);
      const request = post({ intent: "add-slot", aktenzeichen: "A 1" });
      const formData = vi.spyOn(request, "formData");

      await expect(action({ request })).rejects.toBe(forbidden);
      expect(formData).not.toHaveBeenCalled();
      expect(createDraftAppointment).not.toHaveBeenCalled();
    });
  });

  describe("loading", () => {
    it("returns the signed-in user and no draft for a new Terminanfrage", async () => {
      const request = new Request("http://localhost/overview/new");
      await expect(loader({ request })).resolves.toMatchObject({
        user: judge,
        draft: null,
      });
      expect(getAppointment).not.toHaveBeenCalled();
    });

    it("describes the slots of a reopened draft for the table", async () => {
      const request = new Request("http://localhost/overview/new?entwurf=d1");

      const result = await loader({ request });

      expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(result.draft).toMatchObject({
        id: "d1",
        aktenzeichen: "A 1",
        participants: [
          { id: "p1", email: "person.a@example.com", safeId: null, name: null },
          { id: "p2", email: null, safeId: null, name: "Person B" },
        ],
        slots: [
          { id: "s5", date: "Montag, 5. Januar 2099", time: "09:00 bis 10:00" },
          { id: "s6", date: "Dienstag, 6. Januar 2099", time: "09:00 bis 10:00" },
        ],
      });
    });

    it("answers 404 for a draft that does not exist or belongs to someone else", async () => {
      vi.mocked(getAppointment).mockResolvedValue(undefined);
      const request = new Request("http://localhost/overview/new?entwurf=nope");

      await expect(loader({ request })).rejects.toMatchObject({ init: { status: 404 } });
    });

    it("sends the user to the overview when the appointment is already published", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "open",
        aktenzeichen: "A 1",
        slots: [stored("5")],
      });
      const request = new Request("http://localhost/overview/new?entwurf=d1");

      await expect(loader({ request })).rejects.toMatchObject({ status: 302 });
    });
  });

  describe("leaving for a slot page", () => {
    it("creates the draft with the Aktenzeichen on the first visit to the slot page", async () => {
      const response = await callAction(action, {
        request: post({ intent: "add-slot", aktenzeichen: "  A 1 " }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: null,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(response.location).toBe("/overview/new-id/zeitfenster/neu");
    });

    it("creates a draft even when nothing was typed yet", async () => {
      const response = await callAction(action, {
        request: post({ intent: "add-slot", aktenzeichen: "" }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "",
        minDurationMinutes: null,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(response.location).toBe("/overview/new-id/zeitfenster/neu");
    });

    it("saves the typed Aktenzeichen into the existing draft instead of creating another", async () => {
      const response = await callAction(action, {
        request: post({ intent: "add-slot", aktenzeichen: "A 2", appointmentId: "d1" }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 2",
        minDurationMinutes: null,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(createDraftAppointment).not.toHaveBeenCalled();
      expect(response.location).toBe("/overview/d1/zeitfenster/neu");
    });

    it.each([
      ["edit-slot:s5", "/overview/d1/zeitfenster/s5"],
      ["copy-slot:s5", "/overview/d1/zeitfenster/neu?kopie=s5"],
    ])("%s opens the slot page", async (intent, expected) => {
      const response = await callAction(action, {
        request: post({ intent, aktenzeichen: "A 1", appointmentId: "d1" }),
      });

      expect(updateDraftDetails).toHaveBeenCalledOnce();
      expect(response.location).toBe(expected);
    });

    it("answers 404 when the draft to save into is not the user's draft", async () => {
      vi.mocked(updateDraftDetails).mockResolvedValue(false);

      await expect(
        action({ request: post({ intent: "add-slot", aktenzeichen: "A", appointmentId: "x" }) }),
      ).rejects.toMatchObject({ init: { status: 404 } });
    });

    it("refuses an Aktenzeichen that is too long, without saving or leaving", async () => {
      const response = await callAction(action, {
        request: post({ intent: "add-slot", aktenzeichen: "A".repeat(51) }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { aktenzeichen: "Das Aktenzeichen darf höchstens 50 Zeichen lang sein." } },
      });
      expect(createDraftAppointment).not.toHaveBeenCalled();
    });
  });

  describe("people", () => {
    it.each([
      ["add-person-safe-id", "/overview/d1/verfahrensbeteiligte/neu?mit=safe-id"],
      ["add-person-email", "/overview/d1/verfahrensbeteiligte/neu?mit=e-mail"],
      ["edit-person:p1", "/overview/d1/verfahrensbeteiligte/p1"],
    ])("%s saves the Aktenzeichen and opens the page of the person", async (intent, expected) => {
      const response = await callAction(action, {
        request: post({ intent, aktenzeichen: "A 2", appointmentId: "d1" }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 2",
        minDurationMinutes: null,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(response.location).toBe(expected);
    });

    it("creates the draft first when the person is the first thing added", async () => {
      const response = await callAction(action, {
        request: post({ intent: "add-person-safe-id", aktenzeichen: "A 1" }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: null,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(response.location).toBe("/overview/new-id/verfahrensbeteiligte/neu?mit=safe-id");
    });

    it("deletes a person at once and returns to the form", async () => {
      const response = await callAction(action, {
        request: post({ intent: "delete-person:p1", aktenzeichen: "A 1", appointmentId: "d1" }),
      });

      expect(deleteDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", "p1");
      expect(response.location).toBe("/overview/new?entwurf=d1");
    });

    it("answers 404 for a person that is not in the user's draft", async () => {
      vi.mocked(deleteDraftParticipant).mockResolvedValue(false);

      await expect(
        action({
          request: post({ intent: "delete-person:x", aktenzeichen: "A", appointmentId: "d1" }),
        }),
      ).rejects.toMatchObject({ init: { status: 404 } });
    });

    it("goes to the review without any person", async () => {
      vi.mocked(listParticipants).mockResolvedValue([]);

      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(response.location).toBe("/overview/d1/confirm");
    });
  });

  describe("deleting a slot", () => {
    it("deletes it and returns to the form", async () => {
      const response = await callAction(action, {
        request: post({ intent: "delete-slot:s5", aktenzeichen: "A 1", appointmentId: "d1" }),
      });

      expect(deleteDraftSlot).toHaveBeenCalledWith({ db: true }, "1", "d1", "s5");
      expect(response.location).toBe("/overview/new?entwurf=d1");
    });

    it("answers 404 for a slot that is not in the user's draft", async () => {
      vi.mocked(deleteDraftSlot).mockResolvedValue(false);

      await expect(
        action({
          request: post({ intent: "delete-slot:nope", aktenzeichen: "A", appointmentId: "d1" }),
        }),
      ).rejects.toMatchObject({ init: { status: 404 } });
    });
  });

  describe("continuing to the review", () => {
    it("goes to the review with a single slot", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        slots: [stored("5")],
      });

      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(response.location).toBe("/overview/d1/confirm");
    });

    it("goes to the review of a complete draft", async () => {
      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 1",
        minDurationMinutes: 60,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(response.location).toBe("/overview/d1/confirm");
    });

    it("needs an Aktenzeichen, and keeps what was typed", async () => {
      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "  ",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: { aktenzeichen: "  ", errors: { aktenzeichen: "Geben Sie ein Aktenzeichen an." } },
      });
      expect(updateDraftDetails).not.toHaveBeenCalled();
    });

    it("needs at least one slot", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        slots: [],
      });

      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { slots: "Geben Sie mindestens ein Zeitfenster an." } },
      });
    });

    it("reports what is missing when nothing was entered and no draft exists", async () => {
      const response = await callAction(action, {
        request: post({ intent: "next", aktenzeichen: "A 1", minDuration: "60" }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { slots: "Geben Sie mindestens ein Zeitfenster an." } },
      });
      expect(createDraftAppointment).not.toHaveBeenCalled();
      expect(getAppointment).not.toHaveBeenCalled();
    });

    it("names every problem at once when nothing was entered, the slots included", async () => {
      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "",
          minDuration: "",
          responseDeadlineDay: "",
          responseDeadlineMonth: "",
          responseDeadlineYear: "",
        }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: {
          errors: {
            aktenzeichen: "Geben Sie ein Aktenzeichen an.",
            minDuration: "Geben Sie eine Mindestdauer an.",
            slots: "Geben Sie mindestens ein Zeitfenster an.",
            responseDeadline: "Geben Sie ein Rückmeldedatum an.",
          },
        },
      });
      expect(createDraftAppointment).not.toHaveBeenCalled();
    });

    it("checks the saved slots also when a field is wrong, without saving the draft", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        slots: [],
      });

      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "",
          minDuration: "abc",
          appointmentId: "d1",
          responseDeadlineDay: "32",
        }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: {
          errors: {
            aktenzeichen: "Geben Sie ein Aktenzeichen an.",
            minDuration: "Geben Sie die Mindestdauer in ganzen Minuten an, zum Beispiel 30.",
            slots: "Geben Sie mindestens ein Zeitfenster an.",
            responseDeadline: "Geben Sie ein gültiges Datum an.",
          },
        },
      });
      expect(updateDraftDetails).not.toHaveBeenCalled();
    });

    it("flags a saved slot that lies in the past by now", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        slots: [
          {
            id: "old",
            start: Temporal.Instant.from("2020-01-05T08:00:00Z"),
            end: Temporal.Instant.from("2020-01-05T09:00:00Z"),
          },
          stored("6"),
        ],
      });

      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: {
          errors: { rows: { 0: { date: "Das Datum darf nicht in der Vergangenheit liegen." } } },
        },
      });
    });
  });

  describe("minimum duration", () => {
    it("saves it with the Aktenzeichen on the way to another page", async () => {
      await action({
        request: post({ intent: "add-slot", aktenzeichen: "A 1", minDuration: " 90 " }),
      });
      await action({
        request: post({
          intent: "add-person-email",
          aktenzeichen: "A 1",
          minDuration: "45",
          appointmentId: "d1",
        }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: 90,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 1",
        minDurationMinutes: 45,
        courtCode: "B2402",
        responseDeadline: Temporal.PlainDate.from("2099-01-01"),
      });
    });

    it("returns the saved value to the form", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        minDurationMinutes: 90,
        slots: [],
      });

      const result = await loader({
        request: new Request("http://localhost/overview/new?entwurf=d1"),
      });

      expect(result.draft?.minDurationMinutes).toBe(90);
    });

    it.each([
      ["abc", "Geben Sie die Mindestdauer in ganzen Minuten an, zum Beispiel 30."],
      ["0", "Geben Sie die Mindestdauer in ganzen Minuten an, zum Beispiel 30."],
      ["1440", "Die Mindestdauer darf höchstens 1439 Minuten betragen."],
    ])("refuses %j without saving or leaving, and keeps what was typed", async (typed, message) => {
      const response = await callAction(action, {
        request: post({
          intent: "add-slot",
          aktenzeichen: "A 1",
          minDuration: typed,
          appointmentId: "d1",
        }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: { aktenzeichen: "A 1", minDuration: typed, errors: { minDuration: message } },
      });
      expect(updateDraftDetails).not.toHaveBeenCalled();
    });

    it("is needed to continue, and is reported together with a missing Aktenzeichen", async () => {
      const response = await callAction(action, {
        request: post({ intent: "next", aktenzeichen: "", minDuration: "", appointmentId: "d1" }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: {
          errors: {
            aktenzeichen: "Geben Sie ein Aktenzeichen an.",
            minDuration: "Geben Sie eine Mindestdauer an.",
          },
        },
      });
      expect(updateDraftDetails).not.toHaveBeenCalled();
    });

    it("flags every saved slot that is shorter, on its row", async () => {
      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "61",
          appointmentId: "d1",
        }),
      });

      expect(response).toMatchObject({ status: 400, data: { minDuration: "61" } });
      expect(response.data).toHaveProperty("errors.rows", {
        0: { range: "Das Zeitfenster muss mindestens 61 Minuten lang sein." },
        1: { range: "Das Zeitfenster muss mindestens 61 Minuten lang sein." },
      });
    });

    it("accepts slots that are exactly as long", async () => {
      const response = await callAction(action, {
        request: post({
          intent: "next",
          aktenzeichen: "A 1",
          minDuration: "60",
          appointmentId: "d1",
        }),
      });

      expect(response.location).toBe("/overview/d1/confirm");
    });

    it("tells the page whether the judge switched on the pilot feature", async () => {
      const url = "http://localhost/overview/new";
      await expect(loader({ request: new Request(url) })).resolves.toMatchObject({
        minDurationEnabled: true,
      });
      expect(isPilotFeatureEnabled).toHaveBeenCalledWith({ db: true }, "1", "min-duration");

      vi.mocked(isPilotFeatureEnabled).mockResolvedValue(false);
      await expect(loader({ request: new Request(url) })).resolves.toMatchObject({
        minDurationEnabled: false,
      });
    });

    describe("without the pilot feature", () => {
      beforeEach(() => {
        vi.mocked(isPilotFeatureEnabled).mockResolvedValue(false);
      });

      it("ignores a submitted value and leaves the stored one as it is", async () => {
        await action({
          request: post({ intent: "add-slot", aktenzeichen: "A 1", minDuration: "abc" }),
        });
        await action({
          request: post({
            intent: "add-person-email",
            aktenzeichen: "A 1",
            minDuration: "45",
            appointmentId: "d1",
          }),
        });

        expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
          aktenzeichen: "A 1",
          minDurationMinutes: undefined,
          courtCode: "B2402",
          responseDeadline: Temporal.PlainDate.from("2099-01-01"),
        });
        const details = vi.mocked(updateDraftDetails).mock.calls[0]?.[3];
        expect(details).toEqual({
          aktenzeichen: "A 1",
          minDurationMinutes: undefined,
          courtCode: "B2402",
          responseDeadline: Temporal.PlainDate.from("2099-01-01"),
        });
      });

      it("continues without a minimum duration", async () => {
        const response = await callAction(action, {
          request: post({ intent: "next", aktenzeichen: "A 1", appointmentId: "d1" }),
        });

        expect(response.location).toBe("/overview/d1/confirm");
      });

      it("still flags saved slots that are shorter than a stored minimum duration", async () => {
        vi.mocked(getAppointment).mockResolvedValue({
          id: "d1",
          status: "draft",
          aktenzeichen: "A 1",
          minDurationMinutes: 61,
          courtCode: "B2402",
          slots: [stored("5"), stored("6")],
        });

        const response = await callAction(action, {
          request: post({ intent: "next", aktenzeichen: "A 1", appointmentId: "d1" }),
        });

        expect(response.data).toHaveProperty("errors.rows", {
          0: { range: "Das Zeitfenster muss mindestens 61 Minuten lang sein." },
          1: { range: "Das Zeitfenster muss mindestens 61 Minuten lang sein." },
        });
      });
    });
  });

  describe("Rückmeldedatum", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    describe("proposal", () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
        // Monday.
        vi.setSystemTime(new Date("2026-12-07T10:00:00+01:00"));
      });

      it("proposes the judge's working days from today on for a new Terminanfrage", async () => {
        const result = await loadPage();

        // Monday counts as the first of the 3 working days.
        expect(getResponseWorkingDays).toHaveBeenCalledWith({ db: true }, "1");
        expect(result.responseDeadline).toEqual({ day: "09", month: "12", year: "2026" });
        expect(result.note).toBeNull();
      });

      it("uses the number the judge chose", async () => {
        vi.mocked(getResponseWorkingDays).mockResolvedValue(10);

        expect((await loadPage()).responseDeadline).toEqual({
          day: "18",
          month: "12",
          year: "2026",
        });
      });

      it("proposes today for 1 working day", async () => {
        vi.mocked(getResponseWorkingDays).mockResolvedValue(1);

        expect((await loadPage()).responseDeadline).toEqual({
          day: "07",
          month: "12",
          year: "2026",
        });
      });

      it("skips the holidays at the court of the judge", async () => {
        vi.setSystemTime(new Date("2027-01-05T10:00:00+01:00"));
        vi.mocked(getResponseWorkingDays).mockResolvedValue(2);

        // Heilige Drei Könige holds in Bayern, not in Berlin.
        vi.mocked(getCourt).mockResolvedValue("D2000");
        expect((await loadPage()).responseDeadline).toEqual({
          day: "07",
          month: "01",
          year: "2027",
        });
        vi.mocked(getCourt).mockResolvedValue("F1101");
        expect((await loadPage()).responseDeadline).toEqual({
          day: "06",
          month: "01",
          year: "2027",
        });
      });

      it("proposes the same for a draft without a Rückmeldedatum", async () => {
        draftWith(null);

        expect((await loadDraft()).responseDeadline).toEqual({
          day: "09",
          month: "12",
          year: "2026",
        });
      });

      it("prefers the stored Rückmeldedatum of a draft and does not ask for the number", async () => {
        draftWith(Temporal.PlainDate.from("2026-12-30"));

        expect((await loadDraft()).responseDeadline).toEqual({
          day: "30",
          month: "12",
          year: "2026",
        });
        expect(getResponseWorkingDays).not.toHaveBeenCalled();
      });

      it("points out a stored Rückmeldedatum that is a weekend", async () => {
        draftWith(Temporal.PlainDate.from("2026-12-19"));

        expect((await loadDraft()).note).toEqual({ weekend: "Samstag" });
      });

      it("points out a stored Rückmeldedatum that is a holiday at the court of the draft", async () => {
        draftWith(Temporal.PlainDate.from("2027-01-06"), "D2000");

        expect((await loadDraft()).note).toEqual({
          holiday: { name: "Heilige Drei Könige", certain: true },
        });
      });

      it.each([
        ["2099-01-05", true],
        ["2099-01-04", false],
      ])("marks slots before the deadline ends (deadline %s: %s)", async (deadline, before) => {
        draftWith(Temporal.PlainDate.from(deadline));

        const result = await loadDraft();

        expect(result.draft?.slots.map((slot) => slot.beforeDeadline)).toEqual([before, false]);
      });
    });

    describe("saving", () => {
      it("saves the typed day with the draft details", async () => {
        await callAction(action, {
          request: post({
            intent: "add-slot",
            aktenzeichen: "A 1",
            appointmentId: "d1",
            responseDeadlineDay: "24",
            responseDeadlineMonth: "12",
            responseDeadlineYear: "2099",
          }),
        });

        expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
          aktenzeichen: "A 1",
          minDurationMinutes: null,
          courtCode: "B2402",
          responseDeadline: Temporal.PlainDate.from("2099-12-24"),
        });
      });

      it("keeps an empty Rückmeldedatum empty when only saving the draft", async () => {
        const response = await callAction(action, {
          request: post({
            intent: "add-slot",
            aktenzeichen: "A 1",
            responseDeadlineDay: "",
            responseDeadlineMonth: "",
            responseDeadlineYear: "",
          }),
        });

        expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
          aktenzeichen: "A 1",
          minDurationMinutes: null,
          courtCode: "B2402",
          responseDeadline: null,
        });
        expect(response.location).toBe("/overview/new-id/zeitfenster/neu");
      });

      it.each([
        { responseDeadlineDay: "31", responseDeadlineMonth: "2", responseDeadlineYear: "2099" },
        { responseDeadlineDay: "abc", responseDeadlineMonth: "1", responseDeadlineYear: "2099" },
        { responseDeadlineDay: "5", responseDeadlineMonth: "", responseDeadlineYear: "2099" },
      ])("refuses an invalid date without saving: %j", async (typed) => {
        const response = await callAction(action, {
          request: post({ intent: "add-slot", aktenzeichen: "A 1", appointmentId: "d1", ...typed }),
        });

        expect(response).toMatchObject({
          status: 400,
          data: {
            responseDeadline: {
              day: typed.responseDeadlineDay,
              month: typed.responseDeadlineMonth,
              year: typed.responseDeadlineYear,
            },
            errors: { responseDeadline: "Geben Sie ein gültiges Datum an." },
          },
        });
        expect(updateDraftDetails).not.toHaveBeenCalled();
        expect(createDraftAppointment).not.toHaveBeenCalled();
      });

      it("names a missing Rückmeldedatum together with the other problems on Weiter", async () => {
        const response = await callAction(action, {
          request: post({
            intent: "next",
            aktenzeichen: "",
            minDuration: "",
            appointmentId: "d1",
            responseDeadlineDay: "",
            responseDeadlineMonth: "",
            responseDeadlineYear: "",
          }),
        });

        expect(response).toMatchObject({
          status: 400,
          data: {
            errors: {
              aktenzeichen: "Geben Sie ein Aktenzeichen an.",
              minDuration: "Geben Sie eine Mindestdauer an.",
              responseDeadline: "Geben Sie ein Rückmeldedatum an.",
            },
          },
        });
        expect(updateDraftDetails).not.toHaveBeenCalled();
      });

      it("does not require a Rückmeldedatum when only saving the draft with a problem elsewhere", async () => {
        const response = await callAction(action, {
          request: post({
            intent: "add-slot",
            aktenzeichen: "A".repeat(51),
            responseDeadlineDay: "",
            responseDeadlineMonth: "",
            responseDeadlineYear: "",
          }),
        });

        expect(response).toMatchObject({ status: 400 });
        expect(response.data).toHaveProperty("errors.responseDeadline", undefined);
      });

      it("refuses an invalid date also when going on with Weiter", async () => {
        const response = await callAction(action, {
          request: post({
            intent: "next",
            aktenzeichen: "A 1",
            minDuration: "60",
            appointmentId: "d1",
            responseDeadlineDay: "32",
            responseDeadlineMonth: "1",
            responseDeadlineYear: "2099",
          }),
        });

        expect(response).toMatchObject({
          status: 400,
          data: { errors: { responseDeadline: expect.any(String) } },
        });
        expect(updateDraftDetails).not.toHaveBeenCalled();
      });
    });

    describe("continuing to the review", () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
        vi.setSystemTime(new Date("2026-12-07T10:00:00+01:00"));
      });

      it("needs a Rückmeldedatum, and keeps the empty field", async () => {
        const response = await submitNext("", "", "");

        expect(response).toMatchObject({
          status: 400,
          data: {
            responseDeadline: { day: "", month: "", year: "" },
            errors: { responseDeadline: "Geben Sie ein Rückmeldedatum an." },
          },
        });
      });

      it("refuses a day in the past", async () => {
        const response = await submitNext("6", "12", "2026");

        expect(response).toMatchObject({
          status: 400,
          data: {
            responseDeadline: { day: "6", month: "12", year: "2026" },
            errors: {
              responseDeadline: "Das Rückmeldedatum darf nicht in der Vergangenheit liegen.",
            },
          },
        });
      });

      it("accepts today", async () => {
        const response = await submitNext("7", "12", "2026");

        expect(response.location).toBe("/overview/d1/confirm");
        expect(updateDraftDetails).toHaveBeenCalledWith(
          { db: true },
          "1",
          "d1",
          expect.objectContaining({ responseDeadline: Temporal.PlainDate.from("2026-12-07") }),
        );
      });

      it("goes by the Berlin day shortly after midnight", async () => {
        // 00:30 on 8 December in Berlin is still 7 December in UTC.
        vi.setSystemTime(new Date("2026-12-07T23:30:00Z"));

        const response = await submitNext("7", "12", "2026");

        expect(response).toMatchObject({
          status: 400,
          data: {
            errors: {
              responseDeadline: "Das Rückmeldedatum darf nicht in der Vergangenheit liegen.",
            },
          },
        });
      });
    });
  });

  describe("cancelling", () => {
    it("removes an empty draft and returns to the overview", async () => {
      const response = await callAction(action, {
        request: post({ intent: "cancel", aktenzeichen: "", appointmentId: "d1" }),
      });

      expect(deleteDraftIfEmpty).toHaveBeenCalledWith({ db: true }, "1", "d1");
      expect(response.location).toBe("/overview");
    });

    it("has nothing to remove before a draft exists", async () => {
      const response = await callAction(action, {
        request: post({ intent: "cancel", aktenzeichen: "A" }),
      });

      expect(deleteDraftIfEmpty).not.toHaveBeenCalled();
      expect(createDraftAppointment).not.toHaveBeenCalled();
      expect(response.location).toBe("/overview");
    });
  });

  describe("a request no button can send", () => {
    it.each([
      ["an unknown intent", { intent: "explode" }],
      ["no intent", {}],
      ["a row button without a row", { intent: "delete-slot:" }],
      ["a row id on a button that has none", { intent: "next:s5" }],
      ["an unknown row command", { intent: "explode:s5" }],
    ])("answers 400 for %s and saves nothing", async (_case, fields: Record<string, string>) => {
      await expect(
        action({ request: post({ ...fields, aktenzeichen: "A", appointmentId: "d1" }) }),
      ).rejects.toMatchObject({ init: { status: 400 } });
      expect(updateDraftDetails).not.toHaveBeenCalled();
      expect(deleteDraftSlot).not.toHaveBeenCalled();
    });

    it("does not create a draft for an unknown intent", async () => {
      await expect(
        action({ request: post({ intent: "explode", aktenzeichen: "A" }) }),
      ).rejects.toMatchObject({ init: { status: 400 } });
      expect(createDraftAppointment).not.toHaveBeenCalled();
    });
  });

  describe("court", () => {
    it("does not hand the court to the page, but uses the one of the judge", async () => {
      const result = await loader({ request: new Request("http://localhost/overview/new") });

      expect(result).not.toHaveProperty("court");
      expect(getCourt).toHaveBeenCalledWith({ db: true }, "1");
    });

    it("saves the judge's court into the draft and ignores a court sent with the form", async () => {
      await callAction(action, {
        request: post({
          intent: "add-slot",
          aktenzeichen: "A 1",
          appointmentId: "d1",
          courtCode: "D2000",
        }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith(
        { db: true },
        "1",
        "d1",
        expect.objectContaining({ courtCode: "B2402" }),
      );
    });

    it("no longer knows the intent to change the court", async () => {
      expect(
        await callAction(action, {
          request: post({ intent: "edit-court", appointmentId: "d1", aktenzeichen: "A 2" }),
        }),
      ).toMatchObject({ thrown: true, status: 400 });
      expect(updateDraftDetails).not.toHaveBeenCalled();
    });
  });
});

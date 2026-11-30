// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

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
import { hasPilotFeature } from "~/adapters/users/pilot-features.server";
import { getDefaultCourt, setDefaultCourt } from "~/adapters/users/richter.server";
import type { AuthUser } from "~/core/domain/user";

import { action, loader } from "./draft";
import { addFirstSuggestions } from "./suggest.server";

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
  getDefaultCourt: vi.fn(),
  setDefaultCourt: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));
vi.mock("./suggest.server", () => ({ addFirstSuggestions: vi.fn(async () => []) }));
vi.mock("~/adapters/users/pilot-features.server", () => ({
  hasPilotFeature: vi.fn(async () => false),
}));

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
  start: new Date(`2099-01-${day.padStart(2, "0")}T08:00:00Z`),
  end: new Date(`2099-01-${day.padStart(2, "0")}T09:00:00Z`),
});

// Suggested slots on the first days of January 2099.
const suggested = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    start: new Date(Date.UTC(2099, 0, index + 1, 8)),
    end: new Date(Date.UTC(2099, 0, index + 1, 9)),
  }));

function post(fields: Record<string, string>) {
  return new Request("http://localhost/overview/new", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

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
    vi.mocked(getDefaultCourt).mockResolvedValue(null);
    vi.mocked(hasPilotFeature).mockResolvedValue(false);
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
    it("returns the signed-in user and no draft for a new Terminumfrage", async () => {
      const request = new Request("http://localhost/overview/new");
      await expect(loader({ request })).resolves.toMatchObject({
        user: judge,
        draft: null,
        court: null,
        defaultCourt: null,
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
        courtCode: null,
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
        courtCode: null,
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
      ["add-person", "/overview/d1/verfahrensbeteiligte/neu"],
      ["edit-person:p1", "/overview/d1/verfahrensbeteiligte/p1"],
    ])("%s saves the Aktenzeichen and opens the page of the person", async (intent, expected) => {
      const response = await callAction(action, {
        request: post({ intent, aktenzeichen: "A 2", appointmentId: "d1" }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 2",
        minDurationMinutes: null,
      });
      expect(response.location).toBe(expected);
    });

    it("creates the draft first when the person is the first thing added", async () => {
      const response = await callAction(action, {
        request: post({ intent: "add-person", aktenzeichen: "A 1" }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: null,
        courtCode: null,
      });
      expect(response.location).toBe("/overview/new-id/verfahrensbeteiligte/neu");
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

    it("needs at least two slots", async () => {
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

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { slots: "Geben Sie mindestens zwei Zeitfenster an." } },
      });
    });

    it("reports what is missing when nothing was entered and no draft exists", async () => {
      const response = await callAction(action, {
        request: post({ intent: "next", aktenzeichen: "A 1", minDuration: "60" }),
      });

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { slots: "Geben Sie mindestens zwei Zeitfenster an." } },
      });
      expect(createDraftAppointment).not.toHaveBeenCalled();
      expect(getAppointment).not.toHaveBeenCalled();
    });

    it("flags a saved slot that lies in the past by now", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        slots: [
          {
            id: "old",
            start: new Date("2020-01-05T08:00:00Z"),
            end: new Date("2020-01-05T09:00:00Z"),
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
          intent: "add-person",
          aktenzeichen: "A 1",
          minDuration: "45",
          appointmentId: "d1",
        }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: 90,
        courtCode: null,
      });
      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 1",
        minDurationMinutes: 45,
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
    it("shows the default court for a new Terminumfrage, without the list", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue("B2402");

      const result = await loader({ request: new Request("http://localhost/overview/new") });

      expect(result).toMatchObject({
        court: { code: "B2402", name: "Amtsgericht Biberach an der Riß" },
        groups: [],
        defaultCourt: "B2402",
      });
      expect(getDefaultCourt).toHaveBeenCalledWith({ db: true }, "1");
    });

    it("offers the list when the judge has no default court", async () => {
      const result = await loader({ request: new Request("http://localhost/overview/new") });

      expect(result.court).toBeNull();
      expect(result.groups.length).toBeGreaterThan(0);
    });

    it("shows the court of a draft, also when it is not the default court", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue("D2000");

      const result = await loader({
        request: new Request("http://localhost/overview/new?entwurf=d1"),
      });

      expect(result.court).toEqual({ code: "B2402", name: "Amtsgericht Biberach an der Riß" });
    });

    it("offers the list, starting with the default court, for a draft without a court", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue("D2000");
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        courtCode: null,
        slots: [],
      });

      const result = await loader({
        request: new Request("http://localhost/overview/new?entwurf=d1"),
      });

      expect(result).toMatchObject({ court: null, defaultCourt: "D2000" });
      expect(result.groups.length).toBeGreaterThan(0);
    });

    it("starts a new draft with the default court", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue("B2402");

      await callAction(action, { request: post({ intent: "add-slot", aktenzeichen: "A 1" }) });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: null,
        courtCode: "B2402",
      });
    });

    it("starts a new draft with the court picked in the list", async () => {
      await callAction(action, {
        request: post({ intent: "add-slot", aktenzeichen: "A 1", courtCode: "D2000" }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith(
        { db: true },
        "1",
        expect.objectContaining({ courtCode: "D2000" }),
      );
      expect(setDefaultCourt).not.toHaveBeenCalled();
    });

    it("saves the court picked in the list into the draft", async () => {
      await callAction(action, {
        request: post({
          intent: "add-slot",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          courtCode: "D2000",
        }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        aktenzeichen: "A 1",
        minDurationMinutes: null,
        courtCode: "D2000",
      });
    });

    it("keeps the court of the draft when the page shows no list", async () => {
      await callAction(action, {
        request: post({ intent: "add-slot", appointmentId: "d1", aktenzeichen: "A 1" }),
      });

      expect(vi.mocked(updateDraftDetails).mock.calls[0]?.[3].courtCode).toBeUndefined();
    });

    it("saves the picked court as the default when the judge asks and has none", async () => {
      await callAction(action, {
        request: post({
          intent: "add-slot",
          aktenzeichen: "A 1",
          courtCode: "D2000",
          saveAsDefault: "on",
        }),
      });

      expect(setDefaultCourt).toHaveBeenCalledWith({ db: true }, "1", "D2000");
    });

    it("never overwrites a default court", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue("B2402");

      await callAction(action, {
        request: post({
          intent: "add-slot",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          courtCode: "D2000",
          saveAsDefault: "on",
        }),
      });

      expect(setDefaultCourt).not.toHaveBeenCalled();
    });

    it("rejects a court that is not in the list and saves nothing", async () => {
      const outcome = await callAction(action, {
        request: post({
          intent: "add-slot",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          courtCode: "A1000S",
        }),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: {
          courtCode: "A1000S",
          errors: { court: "Wählen Sie ein Gericht aus der Liste aus." },
        },
      });
      expect(updateDraftDetails).not.toHaveBeenCalled();
    });

    it("asks for a court when continuing with the empty option", async () => {
      const outcome = await callAction(action, {
        request: post({
          intent: "next",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          minDuration: "60",
          courtCode: "",
        }),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: { errors: { court: "Wählen Sie ein Gericht aus." } },
      });
    });

    it("does not continue with a draft that has no court", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        courtCode: null,
        slots: [stored("5"), stored("6")],
      });

      const outcome = await callAction(action, {
        request: post({
          intent: "next",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          minDuration: "60",
        }),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: { errors: { court: "Wählen Sie ein Gericht aus." } },
      });
    });

    it("edit-court saves what was typed and opens the page of the court", async () => {
      const outcome = await callAction(action, {
        request: post({ intent: "edit-court", appointmentId: "d1", aktenzeichen: "A 2" }),
      });

      expect(updateDraftDetails).toHaveBeenCalledWith(
        { db: true },
        "1",
        "d1",
        expect.objectContaining({ aktenzeichen: "A 2" }),
      );
      expect(outcome).toMatchObject({ status: 302, location: "/overview/d1/gericht" });
    });

    it("edit-court creates the draft first on a new Terminumfrage", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue("B2402");

      const outcome = await callAction(action, {
        request: post({ intent: "edit-court", aktenzeichen: "" }),
      });

      expect(createDraftAppointment).toHaveBeenCalled();
      expect(outcome).toMatchObject({ status: 302, location: "/overview/new-id/gericht" });
    });
  });

  describe("with the wizard", () => {
    beforeEach(() => {
      vi.mocked(hasPilotFeature).mockResolvedValue(true);
      vi.mocked(getDefaultCourt).mockResolvedValue("B2402");
      vi.mocked(addFirstSuggestions).mockResolvedValue([]);
    });

    it("tells the page to show the first step", async () => {
      const outcome = await callLoader(loader, {
        request: new Request("http://localhost/overview/new"),
      });

      expect(outcome.data).toMatchObject({ wizard: true });
      expect(hasPilotFeature).toHaveBeenCalledWith({ db: true }, "1", "terminumfrage-wizard");
    });

    it("creates the draft and goes on to the time slots with the first suggestions", async () => {
      vi.mocked(addFirstSuggestions).mockResolvedValue(suggested(4));

      const outcome = await callAction(action, {
        request: post({ intent: "next", aktenzeichen: "A 1", minDuration: "30" }),
      });

      expect(createDraftAppointment).toHaveBeenCalledWith({ db: true }, "1", {
        aktenzeichen: "A 1",
        minDurationMinutes: 30,
        courtCode: "B2402",
      });
      expect(addFirstSuggestions).toHaveBeenCalledWith(
        { db: true },
        "1",
        expect.objectContaining({ id: "d1" }),
      );
      expect(outcome).toMatchObject({
        status: 302,
        location: "/overview/new-id/zeitfenster?vorgeschlagen=4",
      });
    });

    it("goes on without a notice when nothing was suggested", async () => {
      const outcome = await callAction(action, {
        request: post({
          intent: "next",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          minDuration: "30",
        }),
      });

      expect(createDraftAppointment).not.toHaveBeenCalled();
      expect(outcome).toMatchObject({ status: 302, location: "/overview/d1/zeitfenster" });
    });

    it("does not need any time slot to go on", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        courtCode: "B2402",
        slots: [],
      });

      const outcome = await callAction(action, {
        request: post({
          intent: "next",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          minDuration: "30",
        }),
      });

      expect(outcome).toMatchObject({ status: 302, location: "/overview/d1/zeitfenster" });
    });

    it("needs the Aktenzeichen and the minimum duration, and creates nothing without them", async () => {
      const outcome = await callAction(action, {
        request: post({ intent: "next", aktenzeichen: "", minDuration: "" }),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: {
          errors: {
            aktenzeichen: "Geben Sie ein Aktenzeichen an.",
            minDuration: "Geben Sie eine Mindestdauer an.",
          },
        },
      });
      expect(createDraftAppointment).not.toHaveBeenCalled();
      expect(addFirstSuggestions).not.toHaveBeenCalled();
    });

    it("needs a court", async () => {
      vi.mocked(getDefaultCourt).mockResolvedValue(null);

      const outcome = await callAction(action, {
        request: post({ intent: "next", aktenzeichen: "A 1", minDuration: "30", courtCode: "" }),
      });

      expect(outcome).toMatchObject({
        status: 400,
        data: { errors: { court: "Wählen Sie ein Gericht aus." } },
      });
      expect(addFirstSuggestions).not.toHaveBeenCalled();
    });

    it("shows the dropdown again for a draft that lost its court", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "d1",
        status: "draft",
        aktenzeichen: "A 1",
        courtCode: null,
        slots: [],
      });

      const outcome = await callAction(action, {
        request: post({
          intent: "next",
          appointmentId: "d1",
          aktenzeichen: "A 1",
          minDuration: "30",
        }),
      });

      expect(outcome).toMatchObject({ status: 302, location: "/overview/new?entwurf=d1" });
      expect(addFirstSuggestions).not.toHaveBeenCalled();
    });

    it.each(["suggest-slot", "back"])(
      "rejects %s, which only the time slots offer",
      async (intent) => {
        const outcome = await callAction(action, {
          request: post({ intent, appointmentId: "d1", aktenzeichen: "A 1" }),
        });

        expect(outcome).toMatchObject({ thrown: true, status: 400 });
        expect(updateDraftDetails).not.toHaveBeenCalled();
      },
    );
  });
});

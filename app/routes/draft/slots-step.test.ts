// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import {
  deleteDraftSlot,
  getAppointment,
  type Appointment,
} from "~/adapters/appointments/appointments.server";
import { requireRole } from "~/adapters/session/session";
import { hasPilotFeature } from "~/adapters/users/pilot-features.server";
import { listSitzungstage } from "~/adapters/users/sitzungstage.server";
import type { AuthUser } from "~/core/domain/user";

import { action, loader } from "./slots-step";
import { addOneSuggestion } from "./suggest.server";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({
  deleteDraftSlot: vi.fn(),
  getAppointment: vi.fn(),
}));
vi.mock("~/adapters/users/pilot-features.server", () => ({ hasPilotFeature: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({ listSitzungstage: vi.fn() }));
vi.mock("./suggest.server", () => ({ addOneSuggestion: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "j1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

// 09:00 to 10:00 Berlin time in January is 08:00 to 09:00 UTC. Far in the future, so the "no past
// dates" rule never trips these tests.
const stored = (day: string) => ({
  id: `s${day}`,
  start: new Date(`2099-01-${day.padStart(2, "0")}T08:00:00Z`),
  end: new Date(`2099-01-${day.padStart(2, "0")}T09:00:00Z`),
});

const draft = (overrides: Partial<Appointment> = {}): Appointment => ({
  id: "d1",
  status: "draft",
  aktenzeichen: "A 1",
  minDurationMinutes: 30,
  courtCode: "B2402",
  slots: [stored("5"), stored("6")],
  ...overrides,
});

const url = (query = "") => `http://localhost/overview/d1/zeitfenster${query}`;
const params = { appointmentId: "d1" };
const get = (query = "") => ({ request: new Request(url(query)), params });
const post = (intent: string) => ({
  request: new Request(url(), { method: "POST", body: new URLSearchParams({ intent }) }),
  params,
});

describe("time slots of the wizard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(getAppointment).mockResolvedValue(draft());
    vi.mocked(hasPilotFeature).mockResolvedValue(true);
    vi.mocked(listSitzungstage).mockResolvedValue([{ id: "t1", weekday: 2, start: 540, end: 780 }]);
    vi.mocked(deleteDraftSlot).mockResolvedValue(true);
  });

  describe("access", () => {
    it("requires the richter role", async () => {
      const forbidden = new Response("Forbidden", { status: 403 });
      vi.mocked(requireRole).mockRejectedValue(forbidden);

      await expect(loader(get())).rejects.toBe(forbidden);
      await expect(action(post("next"))).rejects.toBe(forbidden);
    });

    it("answers 404 for a draft that does not exist or belongs to someone else", async () => {
      vi.mocked(getAppointment).mockResolvedValue(undefined);

      expect(await callLoader(loader, get())).toMatchObject({ thrown: true, status: 404 });
    });

    it("sends a published Terminumfrage to the overview", async () => {
      vi.mocked(getAppointment).mockResolvedValue(draft({ status: "open" }));

      expect(await callLoader(loader, get())).toMatchObject({ location: "/overview" });
    });

    it("sends a judge without the pilot feature to the form", async () => {
      vi.mocked(hasPilotFeature).mockResolvedValue(false);

      expect(await callLoader(loader, get())).toMatchObject({
        thrown: true,
        status: 302,
        location: "/overview/new?entwurf=d1",
      });
      expect(await callAction(action, post("suggest-slot"))).toMatchObject({
        location: "/overview/new?entwurf=d1",
      });
      expect(addOneSuggestion).not.toHaveBeenCalled();
      expect(hasPilotFeature).toHaveBeenCalledWith({ db: true }, "j1", "terminumfrage-wizard");
    });

    it.each([
      ["no Aktenzeichen", { aktenzeichen: " " }],
      ["no minimum duration", { minDurationMinutes: null }],
      ["no court", { courtCode: null }],
    ])("sends a draft with %s back to the first step", async (_, change) => {
      vi.mocked(getAppointment).mockResolvedValue(draft(change));

      expect(await callLoader(loader, get())).toMatchObject({
        location: "/overview/new?entwurf=d1",
      });
    });
  });

  describe("loading", () => {
    it("describes the slots and the minimum duration", async () => {
      const { data } = await callLoader(loader, get());

      expect(data).toMatchObject({
        id: "d1",
        minDurationMinutes: 30,
        slots: [
          { id: "s5", date: "Montag, 5. Januar 2099", time: "09:00 bis 10:00", holiday: null },
          // Heilige Drei Könige, a holiday in Baden-Württemberg, where court B2402 is.
          {
            id: "s6",
            date: "Dienstag, 6. Januar 2099",
            time: "09:00 bis 10:00",
            holiday: { name: "Heilige Drei Könige", certain: true },
          },
        ],
        notice: null,
        withoutSitzungstage: false,
      });
    });

    it("takes the holidays of the Bundesland of the court", async () => {
      // Heilige Drei Könige is a working day in Berlin, where court F1101 is.
      vi.mocked(getAppointment).mockResolvedValue(draft({ courtCode: "F1101" }));

      const { data } = await callLoader(loader, get());
      expect(data).toMatchObject({ slots: [{ holiday: null }, { holiday: null }] });
    });

    it("says that it falls back to weekdays when the judge has no Sitzungstage", async () => {
      vi.mocked(listSitzungstage).mockResolvedValue([]);

      expect((await callLoader(loader, get())).data).toMatchObject({ withoutSitzungstage: true });
    });

    it("says how many slots were suggested", async () => {
      expect((await loader(get("?vorgeschlagen=4"))).notice).toEqual({
        type: "success",
        title: "Wir haben Ihnen 4 Zeitfenster vorgeschlagen. Prüfen Sie sie.",
      });
      expect((await loader(get("?vorgeschlagen=1"))).notice).toEqual({
        type: "success",
        title: "Wir haben Ihnen 1 Zeitfenster vorgeschlagen. Prüfen Sie es.",
      });
    });

    it("names the one slot that was suggested", async () => {
      const start = stored("6").start.getTime();

      expect((await loader(get(`?vorschlag=${start}`))).notice).toEqual({
        type: "success",
        title:
          "Wir haben das Zeitfenster am Dienstag, 6. Januar 2099 von 09:00 bis 10:00 vorgeschlagen.",
      });
    });

    it("names no slot the draft does not have", async () => {
      expect((await loader(get("?vorschlag=123"))).notice).toBeNull();
      expect((await loader(get("?vorgeschlagen=abc"))).notice).toBeNull();
    });

    it("says when nothing could be suggested", async () => {
      expect((await loader(get("?kein-vorschlag"))).notice).toEqual({
        type: "warning",
        title:
          "Wir konnten kein weiteres passendes Zeitfenster finden. Fügen Sie eines selbst hinzu.",
      });
    });
  });

  describe("submitting", () => {
    it("goes back to the first step", async () => {
      expect(await callAction(action, post("back"))).toMatchObject({
        location: "/overview/new?entwurf=d1",
      });
    });

    it.each([
      ["add-slot", "/overview/d1/zeitfenster/neu"],
      ["edit-slot:s5", "/overview/d1/zeitfenster/s5"],
      ["copy-slot:s5", "/overview/d1/zeitfenster/neu?kopie=s5"],
    ])("opens the page of a slot for %s", async (intent, location) => {
      expect(await callAction(action, post(intent))).toMatchObject({ location });
    });

    it("deletes a slot and stays", async () => {
      expect(await callAction(action, post("delete-slot:s5"))).toMatchObject({
        location: "/overview/d1/zeitfenster",
      });
      expect(deleteDraftSlot).toHaveBeenCalledWith({ db: true }, "j1", "d1", "s5");
    });

    it("answers 404 when the slot to delete does not exist", async () => {
      vi.mocked(deleteDraftSlot).mockResolvedValue(false);

      expect(await callAction(action, post("delete-slot:nope"))).toMatchObject({
        thrown: true,
        status: 404,
      });
    });

    it("adds a suggested slot and names it", async () => {
      const suggested = {
        start: new Date("2099-01-12T08:00:00Z"),
        end: new Date("2099-01-12T09:00:00Z"),
      };
      vi.mocked(addOneSuggestion).mockResolvedValue(suggested);

      expect(await callAction(action, post("suggest-slot"))).toMatchObject({
        location: `/overview/d1/zeitfenster?vorschlag=${suggested.start.getTime()}`,
      });
      expect(addOneSuggestion).toHaveBeenCalledWith({ db: true }, "j1", draft());
    });

    it("says when there was nothing to suggest", async () => {
      vi.mocked(addOneSuggestion).mockResolvedValue(undefined);

      expect(await callAction(action, post("suggest-slot"))).toMatchObject({
        location: "/overview/d1/zeitfenster?kein-vorschlag",
      });
    });

    it("goes on to the review when the slots are complete", async () => {
      expect(await callAction(action, post("next"))).toMatchObject({
        location: "/overview/d1/confirm",
      });
    });

    it("asks for at least two slots", async () => {
      vi.mocked(getAppointment).mockResolvedValue(draft({ slots: [stored("5")] }));

      expect(await callAction(action, post("next"))).toMatchObject({
        status: 400,
        data: { errors: { slots: "Geben Sie mindestens zwei Zeitfenster an.", rows: {} } },
      });
    });

    it("flags a slot that is shorter than the minimum duration on its row", async () => {
      vi.mocked(getAppointment).mockResolvedValue(draft({ minDurationMinutes: 90 }));

      expect(await callAction(action, post("next"))).toMatchObject({
        status: 400,
        data: {
          errors: {
            rows: {
              0: { range: "Das Zeitfenster muss mindestens 90 Minuten lang sein." },
              1: { range: "Das Zeitfenster muss mindestens 90 Minuten lang sein." },
            },
          },
        },
      });
    });

    it.each(["add-person", "edit-person:p1", "delete-person:p1", "edit-court", "cancel", "nope"])(
      "rejects %s, which this page does not offer",
      async (intent) => {
        expect(await callAction(action, post(intent))).toMatchObject({ thrown: true, status: 400 });
        expect(deleteDraftSlot).not.toHaveBeenCalled();
      },
    );
  });
});

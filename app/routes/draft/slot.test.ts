// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction } from "~tests/route";

import {
  addDraftSlot,
  getAppointment,
  updateDraftSlot,
} from "~/adapters/appointments/appointments.server";
import { requireRole } from "~/adapters/session/session";
import { getCourt } from "~/adapters/users/richter.server";
import { getHearingHours, listSitzungstage } from "~/adapters/users/sitzungstage.server";
import type { AuthUser } from "~/core/domain/user";

import { action, loader } from "./slot";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({
  addDraftSlot: vi.fn(),
  getAppointment: vi.fn(),
  updateDraftSlot: vi.fn(),
}));
vi.mock("~/adapters/users/richter.server", () => ({
  getCourt: vi.fn(),
  getResponseWorkingDays: vi.fn(async () => 3),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  getHearingHours: vi.fn(),
  listSitzungstage: vi.fn(),
}));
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

const draft = (slots = [stored("5"), stored("6")], status: "draft" | "open" = "draft") => ({
  id: "d1",
  status,
  aktenzeichen: "A 1",
  slots,
});

const fields = (day: string, overrides: Record<string, string> = {}) => ({
  day,
  month: "1",
  year: "2099",
  startHour: "11",
  startMinute: "0",
  endHour: "12",
  endMinute: "30",
  ...overrides,
});

const url = (slotId: string, query = "") =>
  `http://localhost/overview/d1/zeitfenster/${slotId}${query}`;

const post = (slotId: string, body: Record<string, string>) => ({
  request: new Request(url(slotId), { method: "POST", body: new URLSearchParams(body) }),
  params: { appointmentId: "d1", slotId },
});

const get = (slotId: string, query = "") => ({
  request: new Request(url(slotId, query)),
  params: { appointmentId: "d1", slotId },
});
describe("create-termin slot route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(getAppointment).mockResolvedValue(draft());
    vi.mocked(addDraftSlot).mockResolvedValue(true);
    vi.mocked(updateDraftSlot).mockResolvedValue(true);
    vi.mocked(getCourt).mockResolvedValue("B2402");
    vi.mocked(getHearingHours).mockResolvedValue(null);
    vi.mocked(listSitzungstage).mockResolvedValue([]);
  });

  describe("access control", () => {
    it("requires the richter role to load and to submit", async () => {
      const forbidden = new Response("Forbidden", { status: 403 });
      vi.mocked(requireRole).mockRejectedValue(forbidden);

      await expect(loader(get("neu"))).rejects.toBe(forbidden);
      const submission = post("neu", fields("7"));
      const formData = vi.spyOn(submission.request, "formData");
      await expect(action(submission)).rejects.toBe(forbidden);
      expect(formData).not.toHaveBeenCalled();
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("answers 404 for a draft that does not exist or is someone else's", async () => {
      vi.mocked(getAppointment).mockResolvedValue(undefined);

      await expect(loader(get("neu"))).rejects.toMatchObject({ init: { status: 404 } });
      await expect(action(post("neu", fields("7")))).rejects.toMatchObject({
        init: { status: 404 },
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("leaves a published appointment alone", async () => {
      vi.mocked(getAppointment).mockResolvedValue(draft([stored("5")], "open"));

      await expect(loader(get("neu"))).rejects.toMatchObject({ status: 302 });
      await expect(action(post("neu", fields("7")))).rejects.toMatchObject({ status: 302 });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });
  });

  describe("loading", () => {
    it("starts a new slot empty and links back to the form", async () => {
      const result = await loader(get("neu"));

      expect(result).toMatchObject({
        isNew: true,
        cancelHref: "/overview/new?entwurf=d1#zeitfenster",
        values: { day: "", month: "", year: "", startHour: "", endMinute: "" },
      });
    });

    it("starts a new slot with the judge's general Verhandlungszeiten, but no date", async () => {
      vi.mocked(getHearingHours).mockResolvedValue({
        start: Temporal.PlainTime.from("08:30"),
        end: Temporal.PlainTime.from("16:00"),
      });

      const result = await loader(get("neu"));

      expect(getHearingHours).toHaveBeenCalledWith({ db: true }, "1");
      expect(result.values).toEqual({
        day: "",
        month: "",
        year: "",
        startHour: "08",
        startMinute: "30",
        endHour: "16",
        endMinute: "00",
      });
    });

    it("keeps the values of a copied or an edited slot over the Verhandlungszeiten", async () => {
      vi.mocked(getHearingHours).mockResolvedValue({
        start: Temporal.PlainTime.from("08:30"),
        end: Temporal.PlainTime.from("16:00"),
      });

      expect((await loader(get("neu", "?kopie=s6"))).values.startHour).toBe("09");
      expect((await loader(get("s5"))).values.startHour).toBe("09");
    });

    it("starts a copy with the values of the slot it copies", async () => {
      const result = await loader(get("neu", "?kopie=s6"));

      expect(result.isNew).toBe(true);
      expect(result.values).toEqual({
        day: "06",
        month: "01",
        year: "2099",
        startHour: "09",
        startMinute: "00",
        endHour: "10",
        endMinute: "00",
      });
    });

    it("starts empty when the slot to copy does not exist", async () => {
      const result = await loader(get("neu", "?kopie=nope"));
      expect(result.values.day).toBe("");
    });

    it("opens an existing slot with its values", async () => {
      const result = await loader(get("s5"));

      expect(result.isNew).toBe(false);
      expect(result.values.day).toBe("05");
    });

    it("answers 404 for a slot that is not in the draft", async () => {
      await expect(loader(get("nope"))).rejects.toMatchObject({ init: { status: 404 } });
    });
  });

  describe("saving a new slot", () => {
    it("adds it and returns to the form", async () => {
      const response = await callAction(action, post("neu", fields("7")));

      expect(addDraftSlot).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        start: Temporal.Instant.from("2099-01-07T10:00:00Z"),
        end: Temporal.Instant.from("2099-01-07T11:30:00Z"),
      });
      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("adds one entered with the native date and time inputs", async () => {
      const response = await callAction(
        action,
        post("neu", {
          "date.format": "native",
          date: "2099-01-07",
          "start.format": "native",
          start: "11:00",
          "end.format": "native",
          end: "12:30",
        }),
      );

      expect(addDraftSlot).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        start: Temporal.Instant.from("2099-01-07T10:00:00Z"),
        end: Temporal.Instant.from("2099-01-07T11:30:00Z"),
      });
      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("answers 400 for a malformed native date, saving nothing", async () => {
      const response = await callAction(
        action,
        post("neu", {
          ...fields("7"),
          "date.format": "native",
          date: "7.1.2099",
        }),
      );

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { date: "Geben Sie ein gültiges Datum an" } },
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("answers 400 with the problems and the typed values, saving nothing", async () => {
      const typed = fields("40", { endHour: "9" });
      const response = await callAction(action, post("neu", typed));

      expect(response).toMatchObject({
        status: 400,
        data: {
          values: typed,
          errors: {
            date: "Geben Sie ein gültiges Datum an",
            range: "Die Endzeit muss nach der Startzeit liegen",
          },
        },
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("answers 400 for an empty form", async () => {
      const response = await callAction(action, post("neu", {}));

      expect(response).toMatchObject({
        status: 400,
        data: {
          errors: { date: expect.any(String), start: expect.any(String), end: expect.any(String) },
        },
      });
    });

    it("names the slot it overlaps with, by date and time", async () => {
      const response = await callAction(
        action,
        post(
          "neu",
          fields("5", { startHour: "9", startMinute: "30", endHour: "10", endMinute: "30" }),
        ),
      );

      expect(response).toMatchObject({
        status: 400,
        data: {
          errors: {
            overlap:
              "Dieses Zeitfenster überschneidet sich mit dem Zeitfenster am 5. Januar 2099, Montag, 09:00 bis 10:00",
          },
        },
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("lets a slot start when another one ends", async () => {
      const response = await callAction(
        action,
        post("neu", fields("5", { startHour: "10", startMinute: "0", endHour: "11" })),
      );

      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("adds a slot however many the draft already has", async () => {
      vi.mocked(getAppointment).mockResolvedValue(
        draft(Array.from({ length: 25 }, (_, index) => stored(String(index + 1)))),
      );

      const response = await callAction(action, post("neu", fields("30")));

      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
      expect(addDraftSlot).toHaveBeenCalledOnce();
    });

    it("answers 404 when the draft vanished while saving", async () => {
      vi.mocked(addDraftSlot).mockResolvedValue(false);

      await expect(action(post("neu", fields("7")))).rejects.toMatchObject({
        init: { status: 404 },
      });
    });
  });

  describe("saving an existing slot", () => {
    it("replaces the slot and returns to the form", async () => {
      const response = await callAction(action, post("s5", fields("8")));

      expect(updateDraftSlot).toHaveBeenCalledWith({ db: true }, "1", "d1", "s5", {
        start: Temporal.Instant.from("2099-01-08T10:00:00Z"),
        end: Temporal.Instant.from("2099-01-08T11:30:00Z"),
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("does not overlap with itself", async () => {
      const response = await callAction(
        action,
        post("s5", fields("5", { startHour: "9", endHour: "10" })),
      );

      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("still overlaps with the other slots", async () => {
      const response = await callAction(
        action,
        post("s5", fields("6", { startHour: "9", endHour: "10" })),
      );

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { overlap: expect.stringContaining("6. Januar 2099, Dienstag") } },
      });
    });

    it("answers 404 for a slot that is not in the draft", async () => {
      await expect(action(post("nope", fields("8")))).rejects.toMatchObject({
        init: { status: 404 },
      });
      expect(updateDraftSlot).not.toHaveBeenCalled();
    });
  });

  describe("warnings", () => {
    // 25 and 26 December are nationwide holidays. 2099-01-05 is a Monday.
    const christmas = fields("25", { month: "12" });
    const christmasAcknowledged = "2099-12-25T11:00/12:30";

    it("shows the warnings with the typed values and an acknowledgement, saving nothing", async () => {
      const response = await callAction(action, post("neu", christmas));

      expect(response).toMatchObject({
        status: 200,
        data: {
          values: christmas,
          errors: {},
          warnings: ["Am 25. Dezember 2099 ist bundesweiter Feiertag (1. Weihnachtstag)."],
          acknowledgement: christmasAcknowledged,
        },
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("saves the slot on the second Speichern with the same values", async () => {
      const response = await callAction(
        action,
        post("neu", { ...christmas, bestaetigt: christmasAcknowledged }),
      );

      expect(addDraftSlot).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        start: Temporal.Instant.from("2099-12-25T10:00:00Z"),
        end: Temporal.Instant.from("2099-12-25T11:30:00Z"),
      });
      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("warns again when the date or a time changed after the warning", async () => {
      const otherDay = await callAction(
        action,
        post("neu", { ...fields("26", { month: "12" }), bestaetigt: christmasAcknowledged }),
      );
      expect(otherDay.data).toMatchObject({
        warnings: ["Am 26. Dezember 2099 ist bundesweiter Feiertag (2. Weihnachtstag)."],
        acknowledgement: "2099-12-26T11:00/12:30",
      });

      const otherTime = await callAction(
        action,
        post("neu", { ...christmas, endHour: "13", bestaetigt: christmasAcknowledged }),
      );
      expect(otherTime.data).toMatchObject({ acknowledgement: "2099-12-25T11:00/13:30" });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("shows errors instead of warnings", async () => {
      const response = await callAction(action, post("neu", { ...christmas, endHour: "9" }));

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { range: "Die Endzeit muss nach der Startzeit liegen" } },
      });
      expect(response.data).not.toHaveProperty("warnings");
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("names a holiday of the judge's court", async () => {
      // Amtsgericht Augsburg, in Bayern: Heilige Drei Könige.
      vi.mocked(getCourt).mockResolvedValue("D2102");

      const response = await callAction(action, post("neu", fields("6")));

      expect(response.data).toMatchObject({
        warnings: ["Am 6. Januar 2099 ist Feiertag am Gericht (Heilige Drei Könige)."],
      });
    });

    it("warns about a day that is not one of the judge's Sitzungstage", async () => {
      vi.mocked(listSitzungstage).mockResolvedValue([{ id: "t1", weekday: 1, hours: null }]);

      const response = await callAction(action, post("neu", fields("7")));

      expect(listSitzungstage).toHaveBeenCalledWith({ db: true }, "1");
      expect(response.data).toMatchObject({
        warnings: ["Der 7. Januar 2099 ist ein Mittwoch. Ihr Sitzungstag ist der Montag."],
      });
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("saves a slot on a Sitzungstag that is no holiday right away", async () => {
      vi.mocked(listSitzungstage).mockResolvedValue([{ id: "t1", weekday: 1, hours: null }]);

      const response = await callAction(action, post("neu", fields("12")));

      expect(response.location).toBe("/overview/new?entwurf=d1#zeitfenster");
    });

    it("warns when an existing slot is moved to a holiday", async () => {
      const response = await callAction(action, post("s5", christmas));

      expect(response.data).toMatchObject({ acknowledgement: christmasAcknowledged });
      expect(updateDraftSlot).not.toHaveBeenCalled();
    });
  });
});

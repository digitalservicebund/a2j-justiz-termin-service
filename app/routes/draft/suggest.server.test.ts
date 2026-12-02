// @vitest-environment node
import type { Kysely } from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addDraftSlot, type Appointment } from "~/adapters/appointments/appointments.server";
import { listParticipants } from "~/adapters/appointments/participants.server";
import { listRejectedSlots, readCommitments } from "~/adapters/appointments/suggestions.server";
import { listSitzungstage } from "~/adapters/users/sitzungstage.server";
import type { AnsweredSlot } from "~/core/domain/availability";
import type { Database } from "~/database/types";

import {
  addFirstSuggestions,
  addOneSuggestion,
  openOffers,
  toDayRanges,
  toTimeRange,
} from "./suggest.server";

vi.mock("~/adapters/appointments/appointments.server", () => ({ addDraftSlot: vi.fn() }));
vi.mock("~/adapters/appointments/participants.server", () => ({ listParticipants: vi.fn() }));
vi.mock("~/adapters/appointments/suggestions.server", () => ({
  listRejectedSlots: vi.fn(),
  readCommitments: vi.fn(),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({ listSitzungstage: vi.fn() }));

const db = {} as Kysely<Database>;

// Tuesday, 1 December 2026, 11:00 in Berlin. Ten working days later is Tuesday, 15 December.
const now = new Date("2026-12-01T10:00:00Z");

// Berlin is UTC+1 in winter.
const winter = (date: string, from: string, to: string) => ({
  start: new Date(`${date}T${from}:00+01:00`),
  end: new Date(`${date}T${to}:00+01:00`),
});

const draft = (overrides: Partial<Appointment> = {}): Appointment => ({
  id: "d1",
  aktenzeichen: "A 1",
  status: "draft",
  minDurationMinutes: 30,
  courtCode: "B2402",
  slots: [],
  ...overrides,
});

const person = (id: string, email: string | null) => ({
  id,
  email,
  safeId: email ? null : `safe.${id}`,
  name: null,
});

const answered = (id: string, range: { start: Date; end: Date }, open: boolean): AnsweredSlot => ({
  id,
  ...range,
  responses: [],
  remaining: open ? [range] : [],
});

const addedRanges = () => vi.mocked(addDraftSlot).mock.calls.map(([, , , range]) => range);

describe("toDayRanges", () => {
  it("gives the Berlin wall-clock times of a range within one day", () => {
    expect(toDayRanges(winter("2026-12-15", "09:00", "10:30"))).toEqual([
      { date: "2026-12-15", start: 540, end: 630 },
    ]);
  });

  it("splits a range at midnight", () => {
    expect(
      toDayRanges({
        start: new Date("2026-12-15T22:00:00+01:00"),
        end: new Date("2026-12-17T01:00:00+01:00"),
      }),
    ).toEqual([
      { date: "2026-12-15", start: 1320, end: 1440 },
      { date: "2026-12-16", start: 0, end: 1440 },
      { date: "2026-12-17", start: 0, end: 60 },
    ]);
  });

  it("uses summer time in summer", () => {
    expect(
      toDayRanges({
        start: new Date("2027-04-06T07:00:00Z"),
        end: new Date("2027-04-06T08:00:00Z"),
      }),
    ).toEqual([{ date: "2027-04-06", start: 540, end: 600 }]);
  });
});

describe("toTimeRange", () => {
  it("turns Berlin wall-clock times into instants, in winter and in summer", () => {
    expect(toTimeRange({ date: "2026-12-15", start: 540, end: 600 })).toEqual(
      winter("2026-12-15", "09:00", "10:00"),
    );
    // The week after the switch to summer time.
    expect(toTimeRange({ date: "2027-03-29", start: 540, end: 600 })).toEqual({
      start: new Date("2027-03-29T07:00:00Z"),
      end: new Date("2027-03-29T08:00:00Z"),
    });
  });
});

describe("openOffers", () => {
  it("gives every slot that is not ruled out the chance 1 in the number of such slots", () => {
    const survey = {
      minDurationMinutes: 30,
      slots: [
        answered("a", winter("2026-12-15", "09:00", "12:00"), true),
        answered("b", winter("2026-12-16", "09:00", "12:00"), true),
        answered("c", winter("2026-12-17", "09:00", "12:00"), false),
      ],
    };
    expect(openOffers([survey])).toEqual([
      { date: "2026-12-15", start: 540, end: 720, weight: 0.5 },
      { date: "2026-12-16", start: 540, end: 720, weight: 0.5 },
    ]);
  });

  it("only counts what the answers left of a slot", () => {
    const slot = {
      ...answered("a", winter("2026-12-15", "09:00", "12:00"), true),
      remaining: [winter("2026-12-15", "10:00", "11:00")],
    };
    expect(openOffers([{ minDurationMinutes: 30, slots: [slot] }])).toEqual([
      { date: "2026-12-15", start: 600, end: 660, weight: 1 },
    ]);
  });
});

describe("adding suggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(addDraftSlot).mockResolvedValue(true);
    vi.mocked(listParticipants).mockResolvedValue([]);
    vi.mocked(listRejectedSlots).mockResolvedValue([]);
    vi.mocked(listSitzungstage).mockResolvedValue([]);
    vi.mocked(readCommitments).mockResolvedValue({ confirmed: [], open: [] });
  });

  describe("addFirstSuggestions", () => {
    it("adds four slots to a fresh draft, from Monday to Friday 9:00 to 18:00 without Sitzungstage", async () => {
      const added = await addFirstSuggestions(db, "j1", draft(), now);

      expect(added).toEqual([
        winter("2026-12-15", "09:00", "10:00"),
        winter("2026-12-21", "17:00", "18:00"),
        winter("2026-12-30", "09:00", "10:00"),
        winter("2027-01-07", "17:00", "18:00"),
      ]);
      expect(addDraftSlot).toHaveBeenCalledTimes(4);
      expect(vi.mocked(addDraftSlot).mock.calls[0]?.slice(0, 3)).toEqual([db, "j1", "d1"]);
    });

    it("adds one more for every three persons", async () => {
      vi.mocked(listParticipants).mockResolvedValue(
        ["1", "2", "3"].map((id) => person(id, `person.${id}@example.com`)),
      );

      expect(await addFirstSuggestions(db, "j1", draft(), now)).toHaveLength(5);
    });

    it("starts later when a person has no e-mail address", async () => {
      vi.mocked(listParticipants).mockResolvedValue([person("1", null)]);

      const [first] = await addFirstSuggestions(db, "j1", draft(), now);
      expect(first).toEqual(winter("2026-12-22", "09:00", "10:00"));
    });

    it("uses the judge's Sitzungstage", async () => {
      vi.mocked(listSitzungstage).mockResolvedValue([
        { id: "t1", weekday: 4, start: 8 * 60 + 30, end: 12 * 60 },
      ]);

      const [first] = await addFirstSuggestions(db, "j1", draft(), now);
      expect(first).toEqual(winter("2026-12-17", "08:30", "09:30"));
    });

    it("keeps clear of confirmed appointments and of slots offered elsewhere", async () => {
      vi.mocked(readCommitments).mockResolvedValue({
        confirmed: [winter("2026-12-15", "09:00", "12:00")],
        open: [
          {
            minDurationMinutes: 30,
            slots: [answered("o1", winter("2026-12-15", "12:00", "18:00"), true)],
          },
        ],
      });

      const [first] = await addFirstSuggestions(db, "j1", draft(), now);
      expect(first).toEqual(winter("2026-12-16", "09:00", "10:00"));
    });

    it("counts working days without the public holidays at the court of the draft", async () => {
      // Friday, 11 December, 11:00 in Berlin. The 1. Weihnachtstag is no working day, so the tenth
      // working day is Monday, 28 December.
      const [first] = await addFirstSuggestions(
        db,
        "j1",
        draft(),
        new Date("2026-12-11T10:00:00Z"),
      );
      expect(first).toEqual(winter("2026-12-28", "09:00", "10:00"));
    });

    it("counts from the Berlin day shortly after midnight, when the UTC day is still the day before", async () => {
      // 00:30 on Friday, 11 December in Berlin, but Thursday in UTC. From Thursday, the tenth
      // working day would be Thursday, 24 December; from Friday it is Monday, 28 December, after
      // the 1. Weihnachtstag.
      const [first] = await addFirstSuggestions(
        db,
        "j1",
        draft(),
        new Date("2026-12-10T23:30:00Z"),
      );
      expect(first).toEqual(winter("2026-12-28", "09:00", "10:00"));
    });

    it("adds nothing to a draft that has slots", async () => {
      const slots = [{ id: "s1", ...winter("2026-12-15", "09:00", "10:00") }];

      expect(await addFirstSuggestions(db, "j1", draft({ slots }), now)).toEqual([]);
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("adds nothing to a draft the judge deleted slots from", async () => {
      vi.mocked(listRejectedSlots).mockResolvedValue([winter("2026-12-15", "09:00", "10:00")]);

      expect(await addFirstSuggestions(db, "j1", draft(), now)).toEqual([]);
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("adds nothing to a draft without a minimum duration", async () => {
      expect(await addFirstSuggestions(db, "j1", draft({ minDurationMinutes: null }), now)).toEqual(
        [],
      );
      expect(listSitzungstage).not.toHaveBeenCalled();
    });
  });

  describe("addOneSuggestion", () => {
    it("adds the best next slot, next to the ones the draft has", async () => {
      const slots = [{ id: "s1", ...winter("2026-12-15", "09:00", "10:00") }];

      expect(await addOneSuggestion(db, "j1", draft({ slots }), now)).toEqual(
        winter("2026-12-21", "17:00", "18:00"),
      );
      expect(addedRanges()).toEqual([winter("2026-12-21", "17:00", "18:00")]);
    });

    it("never overlaps a slot the judge deleted", async () => {
      vi.mocked(listRejectedSlots).mockResolvedValue([winter("2026-12-15", "09:00", "10:00")]);

      expect(await addOneSuggestion(db, "j1", draft(), now)).toEqual(
        winter("2026-12-15", "10:00", "11:00"),
      );
    });

    it("adds nothing to a draft with twenty slots", async () => {
      const slots = Array.from({ length: 20 }, (_, index) => ({
        id: `s${index}`,
        ...winter(`2027-02-${String(index + 1).padStart(2, "0")}`, "09:00", "10:00"),
      }));

      expect(await addOneSuggestion(db, "j1", draft({ slots }), now)).toBeUndefined();
      expect(addDraftSlot).not.toHaveBeenCalled();
    });

    it("finds nothing when twelve weeks are booked", async () => {
      vi.mocked(readCommitments).mockResolvedValue({
        confirmed: [
          { start: new Date("2026-12-01T00:00:00Z"), end: new Date("2027-04-01T00:00:00Z") },
        ],
        open: [],
      });

      expect(await addOneSuggestion(db, "j1", draft(), now)).toBeUndefined();
    });
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type SentQuery } from "~tests/fake-db";

import { toAnsweredSlot } from "../../core/domain/availability.ts";
import { readAvailability } from "./availability.server.ts";
import { findSurvey, saveAnswer, type Answer } from "./survey.server.ts";

vi.mock("./availability.server.ts", () => ({ readAvailability: vi.fn() }));
vi.mock("./appointments.server.ts", () => ({ nextCalendarSequence: vi.fn() }));
vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

// One slot, from 09:00 to 11:00 UTC, that nobody has answered yet.
const slot = {
  id: "s1",
  start: Temporal.Instant.from("2099-11-09T09:00:00Z"),
  end: Temporal.Instant.from("2099-11-09T11:00:00Z"),
};

const available: Answer = {
  appointmentId: "a1",
  name: "Guest D",
  participantId: "p1",
  availability: [{ slotId: "s1", start: slot.start, end: slot.end }],
};
const unavailable: Answer = { ...available, availability: [] };

type Situation = {
  // The invited guests, and how many of them other than the one answering have not answered.
  invited: number;
  waitingFor: number;
  // When the judge was told that the Terminanfrage is finished.
  notifiedAt?: Date | null;
  // How many rows the update of finished_notified_at changes: none when another answer was first.
  marked?: bigint;
  // How many guests answered through the universal link so far.
  universalGuests?: number;
};

// The database as saveAnswer finds it, for a personal link that has not answered yet.
function database({
  invited,
  waitingFor,
  notifiedAt = null,
  marked = 1n,
  universalGuests = 0,
}: Situation) {
  return fakeDb(({ sql }: SentQuery) => {
    if (sql.startsWith('select "id", "finished_notified_at" from "appointment"')) {
      return { rows: [{ id: "a1", finished_notified_at: notifiedAt }] };
    }
    if (sql.startsWith('select "id" from "participant" where')) return { rows: [{ id: "p1" }] };
    if (sql.includes('as "universal_guests"')) {
      return { rows: [{ universal_guests: String(universalGuests) }] };
    }
    if (sql.includes("count(*)")) {
      return { rows: [{ invited: String(invited), waiting_for: String(waitingFor) }] };
    }
    if (sql.startsWith('insert into "participant" ')) return { rows: [{ id: "p9" }] };
    if (sql.startsWith('insert into "participant_response" ')) {
      return { rows: [{ id: "r1", slot_id: "s1" }] };
    }
    if (sql.includes('set "finished_notified_at"')) return { numAffectedRows: marked };
    return { rows: [], numAffectedRows: 1n };
  });
}

const marks = (queries: SentQuery[]) =>
  queries.filter(({ sql }) => sql.includes('set "finished_notified_at"'));

describe("saveAnswer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(readAvailability).mockResolvedValue({
      minDurationMinutes: null,
      slots: [toAnsweredSlot(slot, [])],
    });
  });

  it("does not finish the Terminanfrage while an invited guest has not answered", async () => {
    const { db, queries } = database({ invited: 2, waitingFor: 1 });

    expect(await saveAnswer(db, available)).toEqual({
      saved: true,
      participantId: "p1",
      finished: null,
    });
    expect(marks(queries)).toEqual([]);
  });

  it("finishes it with the answer of the last invited guest and marks it in the transaction", async () => {
    const { db, queries } = database({ invited: 2, waitingFor: 0 });

    expect(await saveAnswer(db, available)).toMatchObject({
      saved: true,
      finished: "all-answered",
    });
    const [mark] = marks(queries);
    expect(mark!.sql).toMatch(/where "id" = \$2 and "finished_notified_at" is null$/);
    expect(mark!.parameters).toEqual([expect.any(Date), "a1"]);
    // The appointment is locked first, and the mark is part of the same transaction.
    const sqls = queries.map(({ sql }) => sql);
    expect(sqls[0]).toBe("begin");
    expect(sqls[1]).toMatch(/for update$/);
    expect(sqls.indexOf(mark!.sql)).toBeLessThan(sqls.indexOf("commit"));
  });

  it("does not change the status when everyone answered", async () => {
    const { db, queries } = database({ invited: 1, waitingFor: 0 });

    await saveAnswer(db, available);

    expect(queries.some(({ sql }) => sql.includes('set "status"'))).toBe(false);
  });

  it("counts only the invited guests, not the one answering or guests of the universal link", async () => {
    const { db, queries } = database({ invited: 2, waitingFor: 1 });

    await saveAnswer(db, available);

    const count = queries.find(({ sql }) => sql.includes("count(*)"))!;
    expect(count.sql).toContain('"participant"."type" = $');
    expect(count.parameters).toContain("individual");
    expect(count.sql).toContain('"participant"."id" != $');
    expect(count.parameters).toContain("p1");
  });

  it("keeps it open and unfinished when the answer leaves no window for everyone", async () => {
    const { db, queries } = database({ invited: 3, waitingFor: 2 });

    expect(await saveAnswer(db, unavailable)).toMatchObject({ saved: true, finished: null });
    expect(queries.some(({ sql }) => sql.includes('set "status"'))).toBe(false);
    expect(marks(queries)).toEqual([]);
  });

  it("never finishes a Terminanfrage with only guests of the universal link", async () => {
    const { db } = database({ invited: 0, waitingFor: 0 });

    expect(await saveAnswer(db, { ...available, participantId: undefined })).toMatchObject({
      saved: true,
      finished: null,
    });
  });

  it("refuses a new guest through the universal link once it is full, and saves nothing", async () => {
    const { db, queries } = database({ invited: 0, waitingFor: 0, universalGuests: 20 });

    expect(await saveAnswer(db, { ...available, participantId: undefined })).toEqual({
      saved: false,
      reason: "full",
    });
    expect(queries.some(({ sql }) => sql.startsWith("insert"))).toBe(false);
  });

  it("counts the guests of the universal link under the lock on the appointment", async () => {
    const { db, queries } = database({ invited: 0, waitingFor: 0, universalGuests: 19 });

    expect(await saveAnswer(db, { ...available, participantId: undefined })).toMatchObject({
      saved: true,
    });
    const sqls = queries.map(({ sql }) => sql);
    const lock = sqls.findIndex((sql) => sql.startsWith('select "id", "finished_notified_at"'));
    const count = sqls.findIndex((sql) => sql.includes('as "universal_guests"'));
    expect(sqls[lock]).toContain("for update");
    expect(count).toBeGreaterThan(lock);
  });

  it("does not count guests of the universal link for a personal link", async () => {
    const { db, queries } = database({ invited: 2, waitingFor: 1, universalGuests: 20 });

    expect(await saveAnswer(db, available)).toMatchObject({ saved: true });
    expect(queries.some(({ sql }) => sql.includes('as "universal_guests"'))).toBe(false);
  });

  it("offers every proposed window, whatever the others answered", async () => {
    const { db } = database({ invited: 2, waitingFor: 1 });
    vi.mocked(readAvailability).mockResolvedValue({
      minDurationMinutes: null,
      slots: [
        toAnsweredSlot(slot, [
          { participantId: "p2", name: "Guest E", available: false, windows: [] },
        ]),
      ],
    });

    expect(await saveAnswer(db, available)).toMatchObject({ saved: true });
  });

  it("does not finish it again once the judge was told", async () => {
    const { db, queries } = database({
      invited: 2,
      waitingFor: 0,
      notifiedAt: new Date("2099-11-01T10:00:00Z"),
    });

    expect(await saveAnswer(db, available)).toMatchObject({ saved: true, finished: null });
    expect(marks(queries)).toEqual([]);
  });

  it("does not finish it when another answer marked it first", async () => {
    const { db, queries } = database({ invited: 2, waitingFor: 0, marked: 0n });

    expect(await saveAnswer(db, available)).toMatchObject({ saved: true, finished: null });
    expect(marks(queries)).toHaveLength(1);
  });

  it("marks nothing for an answer it does not take", async () => {
    const { db, queries } = database({ invited: 1, waitingFor: 0 });
    // Starts an hour before the slot.
    const outside = {
      slotId: slot.id,
      start: slot.start.subtract({ hours: 1 }),
      end: slot.end,
    };

    expect(await saveAnswer(db, { ...available, availability: [outside] })).toEqual({
      saved: false,
      reason: "unavailable",
    });
    expect(marks(queries)).toEqual([]);
  });
});

// An open appointment, reached through its universal link or the personal link of guest p1.
function surveyDatabase({ personal = false, universalGuests = 0 } = {}) {
  return fakeDb(({ sql }: SentQuery) => {
    if (sql.includes('from "participant" where "token"')) {
      return { rows: personal ? [{ id: "p1", name: "Guest D", appointment_id: "a1" }] : [] };
    }
    if (sql.includes('from "appointment"')) {
      return {
        rows: [
          {
            id: "a1",
            aktenzeichen: "574 C 2/99",
            court_code: null,
            response_deadline: null,
            min_duration_minutes: null,
          },
        ],
      };
    }
    if (sql.includes('as "universal_guests"')) {
      return { rows: [{ universal_guests: String(universalGuests) }] };
    }
    return { rows: [] };
  });
}

describe("findSurvey", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(readAvailability).mockResolvedValue({
      minDurationMinutes: null,
      slots: [toAnsweredSlot(slot, [])],
    });
  });

  it("says the universal link is full once it took 20 guests", async () => {
    expect(await findSurvey(surveyDatabase({ universalGuests: 19 }).db, "t1")).toMatchObject({
      universalLinkFull: false,
    });
    expect(await findSurvey(surveyDatabase({ universalGuests: 20 }).db, "t1")).toMatchObject({
      universalLinkFull: true,
    });
  });

  it("never calls a personal link full, and does not count for it", async () => {
    const { db, queries } = surveyDatabase({ personal: true, universalGuests: 20 });

    expect(await findSurvey(db, "t1")).toMatchObject({ universalLinkFull: false });
    expect(queries.some(({ sql }) => sql.includes('as "universal_guests"'))).toBe(false);
  });
});

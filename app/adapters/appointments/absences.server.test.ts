// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { logAudit } from "../../lib/infra/logging.ts";
import {
  addAbsence,
  deleteAbsence,
  getAppointmentJudgeId,
  listAbsences,
  listAppointmentAbsences,
  updateAbsence,
} from "./absences.server.ts";

const day = (value: string) => Temporal.PlainDate.from(value);

vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listAbsences", () => {
  it("reads the guest's own Abwesenheiten, by start", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [
        { id: "b", start_day: "2027-02-19", end_day: "2027-02-19" },
        { id: "a", start_day: "2026-12-22", end_day: "2027-01-10" },
      ],
    }));

    expect(await listAbsences(db, "p1")).toEqual([
      { id: "a", start: day("2026-12-22"), end: day("2027-01-10") },
      { id: "b", start: day("2027-02-19"), end: day("2027-02-19") },
    ]);
    expect(queries[0]!.sql).toMatch(/where "participant_id" = \$1$/);
    expect(queries[0]!.parameters).toEqual(["p1"]);
  });
});

describe("addAbsence", () => {
  it("stores the days for the guest and records it by ids only", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [{ id: "n", start_day: "2026-12-22", end_day: "2027-01-10" }],
    }));

    expect(
      await addAbsence(db, "p1", { start: day("2026-12-22"), end: day("2027-01-10") }),
    ).toEqual({
      id: "n",
      start: day("2026-12-22"),
      end: day("2027-01-10"),
    });
    expect(queries[0]!.sql).toMatch(/^insert into "absence"/);
    expect(queries[0]!.parameters).toEqual(["p1", "2026-12-22", "2027-01-10"]);
    expect(logAudit).toHaveBeenCalledWith("absence.added", {
      actorId: "p1",
      participantId: "p1",
      absenceId: "n",
    });
  });
});

describe("updateAbsence", () => {
  it("changes only an Abwesenheit of the guest", async () => {
    const { db, queries } = fakeDb(() => ({ numAffectedRows: 1n }));

    expect(
      await updateAbsence(db, "p1", "a", { start: day("2027-02-01"), end: day("2027-02-07") }),
    ).toBe(true);
    expect(queries[0]!.sql).toMatch(/where "id" = \$\d and "participant_id" = \$\d$/);
    expect(queries[0]!.parameters).toEqual(
      expect.arrayContaining(["2027-02-01", "2027-02-07", "a", "p1"]),
    );
    expect(logAudit).toHaveBeenCalledWith("absence.changed", {
      actorId: "p1",
      participantId: "p1",
      absenceId: "a",
    });
  });

  it("is false and records nothing when the guest has no such Abwesenheit", async () => {
    const { db } = fakeDb(() => ({ numAffectedRows: 0n }));

    expect(
      await updateAbsence(db, "p1", "x", { start: day("2027-02-01"), end: day("2027-02-07") }),
    ).toBe(false);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe("deleteAbsence", () => {
  it("deletes only an Abwesenheit of the guest", async () => {
    const { db, queries } = fakeDb(() => ({ numAffectedRows: 1n }));

    expect(await deleteAbsence(db, "p1", "a")).toBe(true);
    expect(queries[0]!.sql).toBe('delete from "absence" where "id" = $1 and "participant_id" = $2');
    expect(queries[0]!.parameters).toEqual(["a", "p1"]);
    expect(logAudit).toHaveBeenCalledWith("absence.deleted", {
      actorId: "p1",
      participantId: "p1",
      absenceId: "a",
    });
  });

  it("is false and records nothing when the guest has no such Abwesenheit", async () => {
    const { db } = fakeDb(() => ({ numAffectedRows: 0n }));

    expect(await deleteAbsence(db, "p1", "x")).toBe(false);
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe("listAppointmentAbsences", () => {
  it("groups the Abwesenheiten of the appointment by person, by name and by start", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [
        {
          id: "x3",
          start_day: "2027-03-01",
          end_day: "2027-03-01",
          participant_id: "p2",
          name: "Person B",
        },
        {
          id: "x2",
          start_day: "2027-02-19",
          end_day: "2027-02-19",
          participant_id: "p1",
          name: "Person A",
        },
        {
          id: "x1",
          start_day: "2026-12-22",
          end_day: "2027-01-10",
          participant_id: "p1",
          name: "Person A",
        },
      ],
    }));

    expect(await listAppointmentAbsences(db, "a1")).toEqual([
      {
        participantId: "p1",
        name: "Person A",
        absences: [
          { id: "x1", start: day("2026-12-22"), end: day("2027-01-10") },
          { id: "x2", start: day("2027-02-19"), end: day("2027-02-19") },
        ],
      },
      {
        participantId: "p2",
        name: "Person B",
        absences: [{ id: "x3", start: day("2027-03-01"), end: day("2027-03-01") }],
      },
    ]);
    expect(queries[0]!.sql).toMatch(/where "participant"\."appointment_id" = \$1$/);
    expect(queries[0]!.parameters).toEqual(["a1"]);
  });

  it("is empty while nobody shared any", async () => {
    expect(await listAppointmentAbsences(fakeDb(() => ({ rows: [] })).db, "a1")).toEqual([]);
  });
});

describe("getAppointmentJudgeId", () => {
  it("names the judge of the appointment, or nobody for an unknown one", async () => {
    expect(
      await getAppointmentJudgeId(fakeDb(() => ({ rows: [{ user_id: "j1" }] })).db, "a1"),
    ).toBe("j1");
    expect(await getAppointmentJudgeId(fakeDb(() => ({ rows: [] })).db, "a1")).toBeUndefined();
  });
});

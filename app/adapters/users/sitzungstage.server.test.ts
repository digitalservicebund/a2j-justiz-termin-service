// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import {
  addSitzungstag,
  getHearingHours,
  getHearingSchedule,
  listSitzungstage,
  setHearingHours,
} from "./sitzungstage.server.ts";

describe("listSitzungstage", () => {
  it("reads the rows by weekday, with or without hours of their own", async () => {
    const { db } = fakeDb(() => ({
      rows: [
        { id: "b", weekday: 4, start_time: "10:00:00", end_time: "15:30:00" },
        { id: "a", weekday: 2, start_time: null, end_time: null },
      ],
    }));

    expect(await listSitzungstage(db, "j1")).toEqual([
      { id: "a", weekday: 2, hours: null },
      {
        id: "b",
        weekday: 4,
        hours: { start: Temporal.PlainTime.from("10:00"), end: Temporal.PlainTime.from("15:30") },
      },
    ]);
  });

  it("refuses a row with a weekday outside Monday to Friday", async () => {
    const { db } = fakeDb(() => ({
      rows: [{ id: "x", weekday: 6, start_time: null, end_time: null }],
    }));

    await expect(listSitzungstage(db, "j1")).rejects.toThrow("Sitzungstag x has weekday 6");
  });
});

describe("addSitzungstag", () => {
  it("stores the hours as wall-clock times, or none", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [{ id: "n", weekday: 1, start_time: null, end_time: null }],
    }));

    await addSitzungstag(db, "j1", { weekday: 1, hours: null });
    await addSitzungstag(db, "j1", {
      weekday: 3,
      hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("12:30") },
    });

    expect(queries[0]!.parameters).toEqual(["j1", 1, null, null]);
    expect(queries[1]!.parameters).toEqual(["j1", 3, "09:00", "12:30"]);
  });
});

describe("getHearingHours", () => {
  it("is null without a richter row or without hours", async () => {
    expect(await getHearingHours(fakeDb(() => ({ rows: [] })).db, "j1")).toBeNull();
    expect(
      await getHearingHours(
        fakeDb(() => ({ rows: [{ hearing_start_time: null, hearing_end_time: null }] })).db,
        "j1",
      ),
    ).toBeNull();
  });

  it("reads the judge's hours", async () => {
    const { db } = fakeDb(() => ({
      rows: [{ hearing_start_time: "08:30:00", hearing_end_time: "16:00:00" }],
    }));

    expect(await getHearingHours(db, "j1")).toEqual({
      start: Temporal.PlainTime.from("08:30"),
      end: Temporal.PlainTime.from("16:00"),
    });
  });
});

describe("setHearingHours", () => {
  it("creates the row or updates the hours, and leaves the rest alone", async () => {
    const { db, queries } = fakeDb();

    await setHearingHours(db, "j1", {
      start: Temporal.PlainTime.from("08:30"),
      end: Temporal.PlainTime.from("16:00"),
    });
    await setHearingHours(db, "j1", null);

    const [{ sql, parameters }] = queries as [(typeof queries)[0]];
    expect(sql).toMatch(
      /^insert into "richter" \("user_id", "hearing_start_time", "hearing_end_time"\) values/,
    );
    expect(sql).not.toContain("court_code");
    expect(parameters.slice(0, 5)).toEqual(["j1", "08:30", "16:00", "08:30", "16:00"]);
    expect(queries[1]!.parameters.slice(0, 3)).toEqual(["j1", null, null]);
  });
});

describe("getHearingSchedule", () => {
  it("combines the general hours and the Sitzungstage", async () => {
    const { db } = fakeDb(({ sql }) =>
      sql.includes('from "richter"')
        ? { rows: [{ hearing_start_time: "08:30:00", hearing_end_time: "16:00:00" }] }
        : { rows: [{ id: "a", weekday: 2, start_time: null, end_time: null }] },
    );

    expect(await getHearingSchedule(db, "j1")).toEqual({
      hours: { start: Temporal.PlainTime.from("08:30"), end: Temporal.PlainTime.from("16:00") },
      sitzungstage: [{ id: "a", weekday: 2, hours: null }],
    });
  });
});

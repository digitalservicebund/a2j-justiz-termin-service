import { describe, expect, it } from "vitest";

import { berlinDay, berlinOffsetMinutes, berlinWallClockArray } from "./time-zone.ts";

describe("berlinWallClockArray", () => {
  it.each([
    // Winter time, UTC+1. Months count from 0.
    ["2099-01-05T08:00:00.250Z", [2099, 0, 5, 9, 0, 0, 250]],
    // 00:15 in Berlin is still the day before in UTC.
    ["2099-01-05T23:15:00Z", [2099, 0, 6, 0, 15, 0, 0]],
    // Summer time, UTC+2.
    ["2026-06-30T22:30:00Z", [2026, 6, 1, 0, 30, 0, 0]],
    // The night of the switch to summer time: 01:59 is followed by 03:00.
    ["2026-03-29T00:59:00Z", [2026, 2, 29, 1, 59, 0, 0]],
    ["2026-03-29T01:00:00Z", [2026, 2, 29, 3, 0, 0, 0]],
    // The night of the switch back: 02:30 comes twice.
    ["2026-10-25T00:30:00Z", [2026, 9, 25, 2, 30, 0, 0]],
    ["2026-10-25T01:30:00Z", [2026, 9, 25, 2, 30, 0, 0]],
  ])("shows %s as %j", (instant, wallClock) => {
    expect(berlinWallClockArray(Date.parse(instant))).toEqual(wallClock);
  });
});

describe("berlinOffsetMinutes", () => {
  it.each([
    ["in winter", [2099, 0, 5, 9, 0, 0, 0], 60],
    ["in summer", [2026, 6, 1, 9, 0, 0, 0], 120],
    ["shortly after midnight in winter", [2099, 0, 6, 0, 15, 0, 0], 60],
    ["before the switch to summer time", [2026, 2, 29, 1, 59, 0, 0], 60],
    ["after the switch to summer time", [2026, 2, 29, 3, 0, 0, 0], 120],
    [
      "for a time the switch to summer time skips, the winter offset",
      [2026, 2, 29, 2, 30, 0, 0],
      60,
    ],
    ["for a time the switch back repeats, the later one", [2026, 9, 25, 2, 30, 0, 0], 60],
    ["after the switch back", [2026, 9, 25, 3, 0, 0, 0], 60],
  ])("is right %s", (_, wallClock, offset) => {
    expect(berlinOffsetMinutes(wallClock)).toBe(offset);
  });

  it("turns a wall-clock time back into the instant it was read from", () => {
    for (const instant of [
      "2099-01-05T23:15:00Z",
      "2026-03-29T01:30:00Z",
      "2026-06-30T22:30:00Z",
    ]) {
      const ms = Date.parse(instant);
      const wallClock = berlinWallClockArray(ms);
      const [y, mo, d, h, mi, s, millis] = wallClock;
      expect(
        Date.UTC(y!, mo!, d!, h!, mi!, s!, millis!) - berlinOffsetMinutes(wallClock) * 60_000,
      ).toBe(ms);
    }
  });
});

describe("berlinDay", () => {
  it.each([
    // Summer time, UTC+2: Berlin is already on the next day from 22:00 UTC.
    ["2026-06-30T21:59:00Z", "2026-06-30"],
    ["2026-06-30T22:00:00Z", "2026-07-01"],
    ["2026-06-30T23:30:00Z", "2026-07-01"],
    // Winter time, UTC+1: from 23:00 UTC.
    ["2026-12-31T22:59:00Z", "2026-12-31"],
    ["2026-12-31T23:00:00Z", "2027-01-01"],
  ])("puts %s on %s", (instant, day) => {
    expect(berlinDay(new Date(instant))).toBe(day);
  });

  it("is not the UTC day shortly after midnight in Berlin", () => {
    // 00:30 in Berlin is 22:30 UTC the day before.
    expect(berlinDay(new Date("2026-09-17T22:30:00Z"))).toBe("2026-09-18");
  });

  it("pads month and day so that days sort as strings", () => {
    expect(berlinDay(new Date("2026-01-05T12:00:00Z"))).toBe("2026-01-05");
  });
});

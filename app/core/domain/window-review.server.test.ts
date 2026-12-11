import { describe, expect, it } from "vitest";

import { toAnsweredSlot, type SlotResponse } from "./availability.ts";
import type { SitzungstagEntry } from "./sitzungstag.ts";
import {
  DEFAULT_FILTERS,
  effectiveMinDuration,
  reviewWindows,
  type WindowFilters,
} from "./window-review.server.ts";

// January is winter time, Berlin is UTC+1: 10:00 Berlin time is 09:00 UTC.
const at = (day: string, time: string) => {
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date, hour - 1, minute));
};

// Thursday 14 January 2027, 10:00 to 14:00, and Monday 18 January 2027, 09:00 to 11:00.
const thursday = { id: "s1", start: at("2027-01-14", "10:00"), end: at("2027-01-14", "14:00") };
const monday = { id: "s2", start: at("2027-01-18", "09:00"), end: at("2027-01-18", "11:00") };

const range = (day: string, from: string, to: string) => ({
  start: at(day, from),
  end: at(day, to),
});

const answer = (participantId: string, windows: SlotResponse["windows"]): SlotResponse => ({
  participantId,
  name: participantId,
  available: windows.length > 0,
  windows,
});

// The example of the design question: Person A from 10:00 to 11:30, Person B the whole time,
// Person C from 10:00 to 11:00 and from 13:00 to 14:00.
const slots = [
  toAnsweredSlot(thursday, [
    answer("a", [range("2027-01-14", "10:00", "11:30")]),
    answer("b", [range("2027-01-14", "10:00", "14:00")]),
    answer("c", [range("2027-01-14", "10:00", "11:00"), range("2027-01-14", "13:00", "14:00")]),
  ]),
  toAnsweredSlot(monday, [answer("a", []), answer("b", [range("2027-01-18", "09:00", "11:00")])]),
];

// Thursday is a Sitzungstag, Monday is not.
const sitzungstage: SitzungstagEntry[] = [{ weekday: 4, hours: null }];

const everyDay: WindowFilters = { ...DEFAULT_FILTERS, sitzungstageOnly: false };

const review = (
  filters: Partial<WindowFilters>,
  options: { sitzungstage?: SitzungstagEntry[]; minDurationMinutes?: number | null } = {},
) =>
  reviewWindows(
    slots,
    { ...everyDay, ...filters },
    {
      sitzungstage: options.sitzungstage ?? [],
      minDurationMinutes: options.minDurationMinutes ?? null,
    },
  ).map(({ slotId, start, end }) => ({ slotId, start, end }));

const row = (slotId: string, day: string, from: string, to: string) => ({
  slotId,
  ...range(day, from, to),
});

describe("reviewWindows", () => {
  it("leaves the time in which everyone who answered has time", () => {
    // Person A cannot make Monday at all.
    expect(review({})).toEqual([row("s1", "2027-01-14", "10:00", "11:00")]);
  });

  it("counts only the answers of the required participants", () => {
    expect(review({ required: new Set(["b", "c"]) })).toEqual([
      row("s1", "2027-01-14", "10:00", "11:00"),
      row("s1", "2027-01-14", "13:00", "14:00"),
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
    expect(review({ required: new Set(["a", "b"]) })).toEqual([
      row("s1", "2027-01-14", "10:00", "11:30"),
    ]);
  });

  it("leaves every slot whole when nobody is required", () => {
    expect(review({ required: new Set() })).toEqual([
      row("s1", "2027-01-14", "10:00", "14:00"),
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
  });

  it("does not narrow a slot for a required participant without an answer", () => {
    // Person D was invited, or answered behind the general link, and has not answered these slots.
    expect(review({ required: new Set(["b", "d"]) })).toEqual([
      row("s1", "2027-01-14", "10:00", "14:00"),
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
  });

  it("cuts the windows at 12:00 for Vormittags and Nachmittags", () => {
    const required = new Set(["b"]);
    expect(review({ required, timeOfDay: "morning" })).toEqual([
      row("s1", "2027-01-14", "10:00", "12:00"),
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
    expect(review({ required, timeOfDay: "afternoon" })).toEqual([
      row("s1", "2027-01-14", "12:00", "14:00"),
    ]);
  });

  it("drops a window that lies wholly on the other side of 12:00", () => {
    const required = new Set(["c"]);
    expect(review({ required, timeOfDay: "morning" })).toEqual([
      row("s1", "2027-01-14", "10:00", "11:00"),
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
    expect(review({ required, timeOfDay: "afternoon" })).toEqual([
      row("s1", "2027-01-14", "13:00", "14:00"),
    ]);
  });

  it("cuts at 12:00 Berlin time in summer as well", () => {
    // Summer time, Berlin is UTC+2: 10:00 to 14:00 is 08:00 to 12:00 UTC.
    const summer = toAnsweredSlot(
      { id: "s3", start: new Date("2027-07-15T08:00:00Z"), end: new Date("2027-07-15T12:00:00Z") },
      [],
    );
    const windows = reviewWindows(
      [summer],
      { ...everyDay, timeOfDay: "morning" },
      { sitzungstage: [], minDurationMinutes: null },
    );
    expect(windows).toEqual([
      { slotId: "s3", start: summer.start, end: new Date("2027-07-15T10:00:00Z") },
    ]);
  });

  it("keeps only Sitzungstage when asked, and every day without Sitzungstage", () => {
    const required = new Set(["b"]);
    expect(review({ required, sitzungstageOnly: true }, { sitzungstage })).toEqual([
      row("s1", "2027-01-14", "10:00", "14:00"),
    ]);
    expect(review({ required, sitzungstageOnly: false }, { sitzungstage })).toHaveLength(2);
    expect(review({ required, sitzungstageOnly: true })).toHaveLength(2);
  });

  it("hides windows shorter than the Mindestdauer, after cutting", () => {
    const required = new Set(["b", "c"]);
    expect(review({ required, minDurationMinutes: 90 })).toEqual([
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
    // The cut leaves 10:00 to 12:00 on Thursday, which is long enough for 2 hours.
    expect(
      review({ required: new Set(["b"]), timeOfDay: "morning", minDurationMinutes: 120 }),
    ).toEqual([
      row("s1", "2027-01-14", "10:00", "12:00"),
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
  });

  it("applies the Mindestdauer of the Terminanfrage too", () => {
    expect(review({ required: new Set(["b", "c"]) }, { minDurationMinutes: 90 })).toEqual([
      row("s2", "2027-01-18", "09:00", "11:00"),
    ]);
  });
});

describe("effectiveMinDuration", () => {
  it("takes the longer of the filter and the Terminanfrage, or none", () => {
    expect(effectiveMinDuration({ minDurationMinutes: null }, null)).toBeNull();
    expect(effectiveMinDuration({ minDurationMinutes: 90 }, null)).toBe(90);
    expect(effectiveMinDuration({ minDurationMinutes: 30 }, 60)).toBe(60);
    expect(effectiveMinDuration({ minDurationMinutes: null }, 45)).toBe(45);
  });
});

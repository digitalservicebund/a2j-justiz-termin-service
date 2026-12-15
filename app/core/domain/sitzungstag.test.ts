import { describe, expect, it } from "vitest";

import {
  compareSitzungstage,
  findSameWeekday,
  hearingHoursOn,
  isSitzungstag,
  isWeekday,
  WEEKDAYS,
  type SitzungstagEntry,
} from "./sitzungstag.ts";

const at = (hour: number, minute = 0) => new Temporal.PlainTime(hour, minute);
const general = { start: at(8, 30), end: at(16) };
const thursdayHours = { start: at(10), end: at(15, 30) };
// Tuesday with the general hours, Thursday with hours of its own.
const sitzungstage: SitzungstagEntry[] = [
  { weekday: 2, hours: null },
  { weekday: 4, hours: thursdayHours },
];

// 8 December 2026 is a Tuesday.
const TUESDAY = Temporal.PlainDate.from("2026-12-08");
const WEDNESDAY = Temporal.PlainDate.from("2026-12-09");
const THURSDAY = Temporal.PlainDate.from("2026-12-10");
const SATURDAY = Temporal.PlainDate.from("2026-12-12");

describe("weekdays", () => {
  it("are Monday to Friday", () => {
    expect(WEEKDAYS).toEqual([1, 2, 3, 4, 5]);
    expect(isWeekday(1)).toBe(true);
    expect(isWeekday(5)).toBe(true);
    expect(isWeekday(0)).toBe(false);
    expect(isWeekday(6)).toBe(false);
    expect(isWeekday(7)).toBe(false);
  });
});

describe("compareSitzungstage", () => {
  it("sorts by weekday", () => {
    const sorted = [
      { weekday: 5 as const, hours: null },
      { weekday: 1 as const, hours: thursdayHours },
      { weekday: 3 as const, hours: null },
    ].sort(compareSitzungstage);
    expect(sorted.map(({ weekday }) => weekday)).toEqual([1, 3, 5]);
  });
});

describe("findSameWeekday", () => {
  const others = [
    { id: "a", weekday: 2 as const, hours: null },
    { id: "b", weekday: 4 as const, hours: thursdayHours },
  ];

  it("finds the entry on the same weekday, whatever its hours", () => {
    expect(findSameWeekday({ weekday: 4, hours: null }, others)?.id).toBe("b");
    expect(findSameWeekday({ weekday: 2, hours: general }, others)?.id).toBe("a");
  });

  it("finds nothing on a free weekday", () => {
    expect(findSameWeekday({ weekday: 1, hours: null }, others)).toBeUndefined();
    expect(findSameWeekday({ weekday: 1, hours: null }, [])).toBeUndefined();
  });
});

describe("isSitzungstag", () => {
  it("is true on the weekdays of the Sitzungstage", () => {
    expect(isSitzungstag(TUESDAY, sitzungstage)).toBe(true);
    expect(isSitzungstag(THURSDAY, sitzungstage)).toBe(true);
    expect(isSitzungstag(Temporal.PlainDate.from("2026-12-15"), sitzungstage)).toBe(true);
  });

  it("is false on other weekdays and on weekends", () => {
    expect(isSitzungstag(WEDNESDAY, sitzungstage)).toBe(false);
    expect(isSitzungstag(SATURDAY, sitzungstage)).toBe(false);
    expect(isSitzungstag(Temporal.PlainDate.from("2026-12-13"), sitzungstage)).toBe(false);
  });

  it("is false on every day without Sitzungstage", () => {
    expect(isSitzungstag(TUESDAY, [])).toBe(false);
  });
});

describe("hearingHoursOn", () => {
  it("takes the Abweichende Verhandlungszeiten of the Sitzungstag", () => {
    expect(hearingHoursOn(THURSDAY, { hours: general, sitzungstage })).toEqual(thursdayHours);
    expect(hearingHoursOn(THURSDAY, { hours: null, sitzungstage })).toEqual(thursdayHours);
  });

  it("takes the general Verhandlungszeiten on a Sitzungstag without its own", () => {
    expect(hearingHoursOn(TUESDAY, { hours: general, sitzungstage })).toEqual(general);
  });

  it("takes the general Verhandlungszeiten on a day that is not a Sitzungstag", () => {
    expect(hearingHoursOn(WEDNESDAY, { hours: general, sitzungstage })).toEqual(general);
    expect(hearingHoursOn(SATURDAY, { hours: general, sitzungstage: [] })).toEqual(general);
  });

  it("is null without any hours", () => {
    expect(hearingHoursOn(TUESDAY, { hours: null, sitzungstage })).toBeNull();
    expect(hearingHoursOn(WEDNESDAY, { hours: null, sitzungstage: [] })).toBeNull();
  });
});

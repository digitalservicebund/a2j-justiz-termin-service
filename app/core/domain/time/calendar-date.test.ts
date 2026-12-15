import { describe, expect, it } from "vitest";

import { calendarDateFrom } from "./calendar-date.ts";

describe("calendarDateFrom", () => {
  it("builds the day from its numbers", () => {
    expect(calendarDateFrom({ year: 2027, month: 2, day: 9 })).toEqual(
      Temporal.PlainDate.from("2027-02-09"),
    );
  });

  it("knows the 29th of February in a leap year", () => {
    expect(calendarDateFrom({ year: 2028, month: 2, day: 29 })).toEqual(
      Temporal.PlainDate.from("2028-02-29"),
    );
  });

  it("is null for a day that does not exist", () => {
    expect(calendarDateFrom({ year: 2027, month: 2, day: 31 })).toBeNull();
    expect(calendarDateFrom({ year: 2027, month: 2, day: 29 })).toBeNull();
    expect(calendarDateFrom({ year: 2027, month: 13, day: 1 })).toBeNull();
    expect(calendarDateFrom({ year: 2027, month: 1, day: 0 })).toBeNull();
  });

  it("is null when a part is missing", () => {
    expect(calendarDateFrom({ year: null, month: 2, day: 9 })).toBeNull();
    expect(calendarDateFrom({ year: 2027, month: null, day: 9 })).toBeNull();
    expect(calendarDateFrom({ year: 2027, month: 2, day: null })).toBeNull();
  });
});

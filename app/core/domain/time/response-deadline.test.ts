import { describe, expect, it } from "vitest";

import { holidayAt } from "../court/holidays.server.ts";
import {
  dayBeforeDeadlineEnds,
  isResponseDeadlineReached,
  isWeekend,
  nthWorkingDay,
  startsBeforeDeadlineEnds,
} from "./response-deadline.ts";

const day = (value: string) => Temporal.PlainDate.from(value);
const noHolidays = () => false;
const isDec9 = (value: Temporal.PlainDate) => value.equals(day("2026-12-09"));
const isDec14 = (value: Temporal.PlainDate) => value.equals(day("2026-12-14"));
const BAYERN = "D2000"; // Oberlandesgericht München
const BERLIN = "F1101";
const holidaysAt = (courtCode: string) => (value: Temporal.PlainDate) =>
  holidayAt(courtCode, value) !== undefined;

describe("weekdays", () => {
  it("knows the weekend", () => {
    expect(isWeekend(day("2026-12-04"))).toBe(false);
    expect(isWeekend(day("2026-12-05"))).toBe(true);
    expect(isWeekend(day("2026-12-06"))).toBe(true);
    expect(isWeekend(day("2026-12-07"))).toBe(false);
  });
});

// December 2026: Monday the 7th to Sunday the 13th.
describe("nthWorkingDay", () => {
  it("counts the day itself as the first working day", () => {
    expect(nthWorkingDay(day("2026-12-08"), 1, noHolidays)).toEqual(day("2026-12-08"));
    // Tuesday the 8th with 3 working days is Thursday the 10th.
    expect(nthWorkingDay(day("2026-12-08"), 3, noHolidays)).toEqual(day("2026-12-10"));
    // Monday with 5 working days is the Friday of the same week.
    expect(nthWorkingDay(day("2026-12-07"), 5, noHolidays)).toEqual(day("2026-12-11"));
  });

  it("starts on a weekend with the next Monday as the first working day", () => {
    expect(nthWorkingDay(day("2026-12-05"), 1, noHolidays)).toEqual(day("2026-12-07"));
    expect(nthWorkingDay(day("2026-12-06"), 1, noHolidays)).toEqual(day("2026-12-07"));
    expect(nthWorkingDay(day("2026-12-05"), 3, noHolidays)).toEqual(day("2026-12-09"));
  });

  it("does not count the day itself when it is a holiday", () => {
    expect(nthWorkingDay(day("2026-12-09"), 1, isDec9)).toEqual(day("2026-12-10"));
    expect(nthWorkingDay(day("2026-12-09"), 2, isDec9)).toEqual(day("2026-12-11"));
  });

  it("skips the weekend", () => {
    expect(nthWorkingDay(day("2026-12-07"), 6, noHolidays)).toEqual(day("2026-12-14"));
    expect(nthWorkingDay(day("2026-12-11"), 2, noHolidays)).toEqual(day("2026-12-14"));
    expect(nthWorkingDay(day("2026-12-07"), 10, noHolidays)).toEqual(day("2026-12-18"));
  });

  it("skips the days that are holidays", () => {
    expect(nthWorkingDay(day("2026-12-07"), 3, isDec9)).toEqual(day("2026-12-10"));
  });

  it("skips a holiday together with the weekend next to it", () => {
    expect(nthWorkingDay(day("2026-12-11"), 2, isDec14)).toEqual(day("2026-12-15"));
  });

  it("crosses the end of the year", () => {
    // 1 January 2027 is a Friday and a holiday everywhere.
    expect(nthWorkingDay(day("2026-12-30"), 3, noHolidays)).toEqual(day("2027-01-01"));
    expect(nthWorkingDay(day("2026-12-30"), 3, holidaysAt(BERLIN))).toEqual(day("2027-01-04"));
  });

  it("is not moved by the clock change in Berlin", () => {
    // Summer time starts on Sunday 29 March 2026, winter time ends on Sunday 25 October 2026.
    expect(nthWorkingDay(day("2026-03-27"), 2, noHolidays)).toEqual(day("2026-03-30"));
    expect(nthWorkingDay(day("2026-10-23"), 2, noHolidays)).toEqual(day("2026-10-26"));
    expect(nthWorkingDay(day("2026-03-23"), 6, noHolidays)).toEqual(day("2026-03-30"));
  });

  it("skips the Christmas holidays, which hold in every Bundesland", () => {
    // Fri 25 and Sat 26 December 2026 are holidays; the weekend follows. Wed 23 and Thu 24 count.
    expect(nthWorkingDay(day("2026-12-23"), 3, holidaysAt(BERLIN))).toEqual(day("2026-12-28"));
  });

  it("skips a holiday of one Bundesland only for its courts", () => {
    // Heilige Drei Könige, Wednesday 6 January 2027, holds in Bayern but not in Berlin.
    expect(nthWorkingDay(day("2027-01-05"), 2, holidaysAt(BAYERN))).toEqual(day("2027-01-07"));
    expect(nthWorkingDay(day("2027-01-05"), 2, holidaysAt(BERLIN))).toEqual(day("2027-01-06"));
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects %s working days", (count) => {
    expect(() => nthWorkingDay(day("2026-12-08"), count, noHolidays)).toThrow(RangeError);
  });
});

describe("isResponseDeadlineReached", () => {
  const deadline = day("2026-11-30");

  it("is not reached before the deadline day", () => {
    expect(
      isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-11-25T10:00:00+01:00")),
    ).toBe(false);
  });

  it("is not reached on the deadline day itself, also at its first moment", () => {
    expect(
      isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-11-30T00:00:00+01:00")),
    ).toBe(false);
  });

  it("is not reached at 23:59 Berlin time on the deadline day", () => {
    expect(
      isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-11-30T23:59:59+01:00")),
    ).toBe(false);
  });

  it("is reached from 00:00 Berlin time on the next day", () => {
    expect(
      isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-12-01T00:00:00+01:00")),
    ).toBe(true);
    expect(
      isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-12-15T12:00:00+01:00")),
    ).toBe(true);
  });

  it("uses the Berlin day, not the UTC day, in winter", () => {
    // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
    expect(isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-11-30T23:30:00Z"))).toBe(
      true,
    );
    // 22:59 UTC is 23:59 in Berlin.
    expect(isResponseDeadlineReached(deadline, Temporal.Instant.from("2026-11-30T22:59:59Z"))).toBe(
      false,
    );
  });

  it("uses the Berlin day, not the UTC day, in summer", () => {
    const summer = day("2026-07-15");
    // 22:00 UTC is 00:00 on 16 July in Berlin (UTC+2).
    expect(isResponseDeadlineReached(summer, Temporal.Instant.from("2026-07-15T21:59:59Z"))).toBe(
      false,
    );
    expect(isResponseDeadlineReached(summer, Temporal.Instant.from("2026-07-15T22:00:00Z"))).toBe(
      true,
    );
  });
});

describe("dayBeforeDeadlineEnds", () => {
  it("is true up to and including the deadline day", () => {
    expect(dayBeforeDeadlineEnds(day("2026-11-29"), day("2026-11-30"))).toBe(true);
    expect(dayBeforeDeadlineEnds(day("2026-11-30"), day("2026-11-30"))).toBe(true);
    expect(dayBeforeDeadlineEnds(day("2026-12-01"), day("2026-11-30"))).toBe(false);
  });
});

describe("startsBeforeDeadlineEnds", () => {
  const deadline = day("2026-11-30");

  it("is true for a slot on the deadline day, also in its last minute", () => {
    expect(
      startsBeforeDeadlineEnds(Temporal.Instant.from("2026-11-30T23:30:00+01:00"), deadline),
    ).toBe(true);
  });

  it("is false for a slot on the next day, also in its first minute", () => {
    expect(
      startsBeforeDeadlineEnds(Temporal.Instant.from("2026-12-01T00:00:00+01:00"), deadline),
    ).toBe(false);
  });

  it("is true for a slot before the deadline", () => {
    expect(
      startsBeforeDeadlineEnds(Temporal.Instant.from("2026-11-10T09:00:00+01:00"), deadline),
    ).toBe(true);
  });

  it("goes by the Berlin day of the slot, not the UTC day", () => {
    // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
    expect(startsBeforeDeadlineEnds(Temporal.Instant.from("2026-11-30T23:30:00Z"), deadline)).toBe(
      false,
    );
  });
});

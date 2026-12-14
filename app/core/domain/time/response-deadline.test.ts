import { describe, expect, it } from "vitest";

import { holidayAt } from "../court/holidays.server.ts";
import {
  dayBeforeDeadlineEnds,
  deadlineMailDays,
  isoWeekdayOf,
  isResponseDeadlineReached,
  isWeekend,
  nextDay,
  nthWorkingDay,
  previousDay,
  startsBeforeDeadlineEnds,
} from "./response-deadline.ts";

const noHolidays = () => false;
const isDec9 = (day: string) => day === "2026-12-09";
const isDec14 = (day: string) => day === "2026-12-14";
const BAYERN = "D2000"; // Oberlandesgericht München
const BERLIN = "F1101";
const holidaysAt = (courtCode: string) => (day: string) => holidayAt(courtCode, day) !== undefined;

describe("nextDay", () => {
  it.each([
    ["2026-11-30", "2026-12-01"],
    ["2026-12-31", "2027-01-01"],
    ["2028-02-28", "2028-02-29"],
    ["2027-02-28", "2027-03-01"],
    // The clock changes do not move a calendar day.
    ["2026-03-28", "2026-03-29"],
    ["2026-03-29", "2026-03-30"],
    ["2026-10-24", "2026-10-25"],
    ["2026-10-25", "2026-10-26"],
  ])("%s is followed by %s", (day, expected) => {
    expect(nextDay(day)).toBe(expected);
  });
});

describe("weekdays", () => {
  it("counts Monday as 1 and Sunday as 7", () => {
    expect(isoWeekdayOf("2026-11-30")).toBe(1);
    expect(isoWeekdayOf("2026-12-06")).toBe(7);
  });

  it("knows the weekend", () => {
    expect(isWeekend("2026-12-04")).toBe(false);
    expect(isWeekend("2026-12-05")).toBe(true);
    expect(isWeekend("2026-12-06")).toBe(true);
    expect(isWeekend("2026-12-07")).toBe(false);
  });
});

// December 2026: Monday the 7th to Sunday the 13th.
describe("nthWorkingDay", () => {
  it("counts the day itself as the first working day", () => {
    expect(nthWorkingDay("2026-12-08", 1, noHolidays)).toBe("2026-12-08");
    // Tuesday the 8th with 3 working days is Thursday the 10th.
    expect(nthWorkingDay("2026-12-08", 3, noHolidays)).toBe("2026-12-10");
    // Monday with 5 working days is the Friday of the same week.
    expect(nthWorkingDay("2026-12-07", 5, noHolidays)).toBe("2026-12-11");
  });

  it("starts on a weekend with the next Monday as the first working day", () => {
    expect(nthWorkingDay("2026-12-05", 1, noHolidays)).toBe("2026-12-07");
    expect(nthWorkingDay("2026-12-06", 1, noHolidays)).toBe("2026-12-07");
    expect(nthWorkingDay("2026-12-05", 3, noHolidays)).toBe("2026-12-09");
  });

  it("does not count the day itself when it is a holiday", () => {
    expect(nthWorkingDay("2026-12-09", 1, isDec9)).toBe("2026-12-10");
    expect(nthWorkingDay("2026-12-09", 2, isDec9)).toBe("2026-12-11");
  });

  it("skips the weekend", () => {
    expect(nthWorkingDay("2026-12-07", 6, noHolidays)).toBe("2026-12-14");
    expect(nthWorkingDay("2026-12-11", 2, noHolidays)).toBe("2026-12-14");
    expect(nthWorkingDay("2026-12-07", 10, noHolidays)).toBe("2026-12-18");
  });

  it("skips the days that are holidays", () => {
    expect(nthWorkingDay("2026-12-07", 3, isDec9)).toBe("2026-12-10");
  });

  it("skips a holiday together with the weekend next to it", () => {
    expect(nthWorkingDay("2026-12-11", 2, isDec14)).toBe("2026-12-15");
  });

  it("crosses the end of the year", () => {
    // 1 January 2027 is a Friday and a holiday everywhere.
    expect(nthWorkingDay("2026-12-30", 3, noHolidays)).toBe("2027-01-01");
    expect(nthWorkingDay("2026-12-30", 3, holidaysAt(BERLIN))).toBe("2027-01-04");
  });

  it("is not moved by the clock change in Berlin", () => {
    // Summer time starts on Sunday 29 March 2026, winter time ends on Sunday 25 October 2026.
    expect(nthWorkingDay("2026-03-27", 2, noHolidays)).toBe("2026-03-30");
    expect(nthWorkingDay("2026-10-23", 2, noHolidays)).toBe("2026-10-26");
    expect(nthWorkingDay("2026-03-23", 6, noHolidays)).toBe("2026-03-30");
  });

  it("skips the Christmas holidays, which hold in every Bundesland", () => {
    // Fri 25 and Sat 26 December 2026 are holidays; the weekend follows. Wed 23 and Thu 24 count.
    expect(nthWorkingDay("2026-12-23", 3, holidaysAt(BERLIN))).toBe("2026-12-28");
  });

  it("skips a holiday of one Bundesland only for its courts", () => {
    // Heilige Drei Könige, Wednesday 6 January 2027, holds in Bayern but not in Berlin.
    expect(nthWorkingDay("2027-01-05", 2, holidaysAt(BAYERN))).toBe("2027-01-07");
    expect(nthWorkingDay("2027-01-05", 2, holidaysAt(BERLIN))).toBe("2027-01-06");
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects %s working days", (count) => {
    expect(() => nthWorkingDay("2026-12-08", count, noHolidays)).toThrow(RangeError);
  });
});

describe("isResponseDeadlineReached", () => {
  const deadline = "2026-11-30";

  it("is not reached before the deadline day", () => {
    expect(isResponseDeadlineReached(deadline, new Date("2026-11-25T10:00:00+01:00"))).toBe(false);
  });

  it("is not reached on the deadline day itself, also at its first moment", () => {
    expect(isResponseDeadlineReached(deadline, new Date("2026-11-30T00:00:00+01:00"))).toBe(false);
  });

  it("is not reached at 23:59 Berlin time on the deadline day", () => {
    expect(isResponseDeadlineReached(deadline, new Date("2026-11-30T23:59:59+01:00"))).toBe(false);
  });

  it("is reached from 00:00 Berlin time on the next day", () => {
    expect(isResponseDeadlineReached(deadline, new Date("2026-12-01T00:00:00+01:00"))).toBe(true);
    expect(isResponseDeadlineReached(deadline, new Date("2026-12-15T12:00:00+01:00"))).toBe(true);
  });

  it("uses the Berlin day, not the UTC day, in winter", () => {
    // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
    expect(isResponseDeadlineReached(deadline, new Date("2026-11-30T23:30:00Z"))).toBe(true);
    // 22:59 UTC is 23:59 in Berlin.
    expect(isResponseDeadlineReached(deadline, new Date("2026-11-30T22:59:59Z"))).toBe(false);
  });

  it("uses the Berlin day, not the UTC day, in summer", () => {
    const summer = "2026-07-15";
    // 22:00 UTC is 00:00 on 16 July in Berlin (UTC+2).
    expect(isResponseDeadlineReached(summer, new Date("2026-07-15T21:59:59Z"))).toBe(false);
    expect(isResponseDeadlineReached(summer, new Date("2026-07-15T22:00:00Z"))).toBe(true);
  });
});

describe("dayBeforeDeadlineEnds", () => {
  it("is true up to and including the deadline day", () => {
    expect(dayBeforeDeadlineEnds("2026-11-29", "2026-11-30")).toBe(true);
    expect(dayBeforeDeadlineEnds("2026-11-30", "2026-11-30")).toBe(true);
    expect(dayBeforeDeadlineEnds("2026-12-01", "2026-11-30")).toBe(false);
  });
});

describe("startsBeforeDeadlineEnds", () => {
  const deadline = "2026-11-30";

  it("is true for a slot on the deadline day, also in its last minute", () => {
    expect(startsBeforeDeadlineEnds(new Date("2026-11-30T23:30:00+01:00"), deadline)).toBe(true);
  });

  it("is false for a slot on the next day, also in its first minute", () => {
    expect(startsBeforeDeadlineEnds(new Date("2026-12-01T00:00:00+01:00"), deadline)).toBe(false);
  });

  it("is true for a slot before the deadline", () => {
    expect(startsBeforeDeadlineEnds(new Date("2026-11-10T09:00:00+01:00"), deadline)).toBe(true);
  });

  it("goes by the Berlin day of the slot, not the UTC day", () => {
    // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
    expect(startsBeforeDeadlineEnds(new Date("2026-11-30T23:30:00Z"), deadline)).toBe(false);
  });
});

describe("previousDay", () => {
  it.each([
    ["2026-12-14", "2026-12-13"],
    ["2027-01-01", "2026-12-31"],
    ["2028-03-01", "2028-02-29"],
    // The clock change in Berlin does not move a day.
    ["2026-03-30", "2026-03-29"],
  ])("the day before %s is %s", (day, before) => {
    expect(previousDay(day)).toBe(before);
  });
});

describe("deadlineMailDays", () => {
  it("names nothing before 01:00 Berlin time", () => {
    expect(deadlineMailDays(new Date("2026-12-13T23:59:00Z"))).toBeNull();
  });

  it("reminds about today's deadline and tells the judge about yesterday's from 01:00", () => {
    expect(deadlineMailDays(new Date("2026-12-14T00:00:00Z"))).toEqual({
      remind: "2026-12-14",
      notify: "2026-12-13",
    });
  });

  it("goes by the Berlin day, not the UTC day, around midnight", () => {
    // 00:30 Berlin time on 15 December, while it is still the 14th in UTC.
    expect(deadlineMailDays(new Date("2026-12-14T23:30:00Z"))).toBeNull();
    // 01:30 Berlin time in summer, 23:30 UTC the day before.
    expect(deadlineMailDays(new Date("2026-06-29T23:30:00Z"))).toEqual({
      remind: "2026-06-30",
      notify: "2026-06-29",
    });
    expect(deadlineMailDays(new Date("2026-06-30T21:30:00Z"))).toEqual({
      remind: "2026-06-30",
      notify: "2026-06-29",
    });
  });
});

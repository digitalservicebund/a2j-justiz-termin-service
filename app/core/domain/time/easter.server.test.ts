import { describe, expect, it } from "vitest";

import { easterSunday } from "./easter.server.ts";

describe("easterSunday", () => {
  it("gives Easter Sunday of the Gregorian calendar", () => {
    // Easter Sunday 2000 to 2040.
    const easter: Record<number, string> = {
      2000: "2000-04-23",
      2001: "2001-04-15",
      2002: "2002-03-31",
      2003: "2003-04-20",
      2004: "2004-04-11",
      2005: "2005-03-27",
      2006: "2006-04-16",
      2007: "2007-04-08",
      2008: "2008-03-23",
      2009: "2009-04-12",
      2010: "2010-04-04",
      2011: "2011-04-24",
      2012: "2012-04-08",
      2013: "2013-03-31",
      2014: "2014-04-20",
      2015: "2015-04-05",
      2016: "2016-03-27",
      2017: "2017-04-16",
      2018: "2018-04-01",
      2019: "2019-04-21",
      2020: "2020-04-12",
      2021: "2021-04-04",
      2022: "2022-04-17",
      2023: "2023-04-09",
      2024: "2024-03-31",
      2025: "2025-04-20",
      2026: "2026-04-05",
      2027: "2027-03-28",
      2028: "2028-04-16",
      2029: "2029-04-01",
      2030: "2030-04-21",
      2031: "2031-04-13",
      2032: "2032-03-28",
      2033: "2033-04-17",
      2034: "2034-04-09",
      2035: "2035-03-25",
      2036: "2036-04-13",
      2037: "2037-04-05",
      2038: "2038-04-25",
      2039: "2039-04-10",
      2040: "2040-04-01",
    };
    for (const [year, day] of Object.entries(easter)) {
      expect(easterSunday(Number(year)).toString()).toBe(day);
    }
  });

  it("reaches the earliest and the latest possible date", () => {
    // 22 March and 25 April are the bounds of Easter Sunday.
    expect(easterSunday(2285).toString()).toBe("2285-03-22");
    expect(easterSunday(1943).toString()).toBe("1943-04-25");
    expect(easterSunday(2038).toString()).toBe("2038-04-25");
  });

  it("falls on a Sunday in every year", () => {
    for (let year = 1900; year <= 2200; year++) {
      expect(easterSunday(year).dayOfWeek).toBe(7);
    }
  });
});

import { describe, expect, it } from "vitest";

import { minutesBetween, parseTimeOfDay, toHoursAndMinutes } from "./time-of-day.ts";

const time = (value: string) => Temporal.PlainTime.from(value);

describe("parseTimeOfDay", () => {
  it("reads an hour and a minute as a time of day", () => {
    expect(parseTimeOfDay("09", "30")).toEqual(time("09:30"));
    expect(parseTimeOfDay("9", "5")).toEqual(time("09:05"));
    expect(parseTimeOfDay("0", "0")).toEqual(time("00:00"));
    expect(parseTimeOfDay("23", "59")).toEqual(time("23:59"));
  });

  it.each([
    ["24", "00"],
    ["12", "60"],
    ["", "00"],
    ["12", ""],
    ["-1", "00"],
    ["1.5", "00"],
    ["abc", "00"],
    ["123", "00"],
  ])("rejects %j:%j", (hour, minute) => {
    expect(parseTimeOfDay(hour, minute)).toBeNull();
  });
});

describe("toHoursAndMinutes", () => {
  it("writes two-digit hours and minutes", () => {
    expect(toHoursAndMinutes(time("09:30"))).toBe("09:30");
    expect(toHoursAndMinutes(time("00:00"))).toBe("00:00");
  });
});

describe("minutesBetween", () => {
  it("counts the minutes from start to end", () => {
    expect(minutesBetween(time("09:30"), time("11:00"))).toBe(90);
    expect(minutesBetween(time("09:30"), time("09:30"))).toBe(0);
  });

  it("is negative when the end comes first", () => {
    expect(minutesBetween(time("11:00"), time("09:30"))).toBe(-90);
  });
});

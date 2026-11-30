import { describe, expect, it } from "vitest";

import { parseNativeDate, parseNativeTime, toNativeDate, toNativeTime } from "./native-input.ts";

describe("parseNativeTime", () => {
  it.each([
    ["09:30", { hour: "09", minute: "30" }],
    ["23:59:00", { hour: "23", minute: "59" }],
    ["00:00:00.000", { hour: "00", minute: "00" }],
    // A browser without a time picker sends what was typed into its text field.
    [" 9:05 ", { hour: "9", minute: "05" }],
  ])("splits %j into hour and minute", (value, parts) => {
    expect(parseNativeTime(value)).toEqual(parts);
  });

  it("keeps an empty time empty", () => {
    expect(parseNativeTime("")).toEqual({ hour: "", minute: "" });
  });

  it.each(["9", "nine", "09-30", "09:3"])(
    "puts %j into the hour, where validation rejects it",
    (value) => {
      expect(parseNativeTime(value)).toEqual({ hour: value, minute: "" });
    },
  );
});

describe("parseNativeDate", () => {
  it("splits a date into day, month and year", () => {
    expect(parseNativeDate("2026-12-03")).toEqual({ day: "03", month: "12", year: "2026" });
    expect(parseNativeDate(" 2027-01-31 ")).toEqual({ day: "31", month: "01", year: "2027" });
  });

  it("keeps an empty date empty", () => {
    expect(parseNativeDate("")).toEqual({ day: "", month: "", year: "" });
  });

  it.each(["3.12.2026", "2026-12-3", "26-12-03", "tomorrow"])(
    "puts %j into the day, where validation rejects it",
    (value) => {
      expect(parseNativeDate(value)).toEqual({ day: value, month: "", year: "" });
    },
  );
});

describe("toNativeTime", () => {
  it("joins hour and minute with two digits each", () => {
    expect(toNativeTime({ hour: "9", minute: "5" })).toBe("09:05");
    expect(toNativeTime({ hour: "23", minute: "59" })).toBe("23:59");
  });

  it.each([
    { hour: "", minute: "" },
    { hour: "24", minute: "00" },
    { hour: "12", minute: "" },
    { hour: "abc", minute: "00" },
  ])("is empty for parts that are no clock time: %j", (parts) => {
    expect(toNativeTime(parts)).toBe("");
  });
});

describe("toNativeDate", () => {
  it("joins the parts as year-month-day with two-digit day and month", () => {
    expect(toNativeDate({ day: "3", month: "12", year: "2026" })).toBe("2026-12-03");
    expect(toNativeDate({ day: "31", month: "01", year: "2027" })).toBe("2027-01-31");
  });

  it.each([
    { day: "", month: "", year: "" },
    { day: "3", month: "12", year: "26" },
    { day: "x", month: "12", year: "2026" },
    { day: "3", month: "", year: "2026" },
  ])("is empty for parts that cannot be a date: %j", (parts) => {
    expect(toNativeDate(parts)).toBe("");
  });

  it("round-trips with parseNativeDate", () => {
    expect(toNativeDate(parseNativeDate("2026-02-28"))).toBe("2026-02-28");
  });
});

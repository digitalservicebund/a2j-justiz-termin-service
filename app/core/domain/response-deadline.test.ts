import { describe, expect, it } from "vitest";

import {
  DEFAULT_RESPONSE_WORKING_DAYS,
  parseResponseWorkingDays,
  responseWorkingDays,
} from "./response-deadline.ts";

const PROBLEM = "Bitte geben Sie eine Zahl zwischen 1 und 60 ein.";

describe("parseResponseWorkingDays", () => {
  it.each([
    ["1", 1],
    ["3", 3],
    ["60", 60],
    [" 12 ", 12],
    ["007", 7],
  ])("accepts %j", (value, days) => {
    expect(parseResponseWorkingDays(value)).toEqual({ days });
  });

  it.each([
    "0",
    "00",
    "-1",
    "61",
    "5.5",
    "5,5",
    "",
    "   ",
    "abc",
    "5 Tage",
    "1e1",
    "+5",
    "1000",
    "99999",
  ])("rejects %j", (value) => {
    expect(parseResponseWorkingDays(value)).toEqual({ problem: PROBLEM });
  });
});

describe("responseWorkingDays", () => {
  it("is 3 for a judge without a row", () => {
    expect(DEFAULT_RESPONSE_WORKING_DAYS).toBe(3);
    expect(responseWorkingDays(undefined)).toBe(3);
  });

  it("takes what the judge chose", () => {
    expect(responseWorkingDays({ response_working_days: 12 })).toBe(12);
    expect(responseWorkingDays({ response_working_days: 1 })).toBe(1);
  });
});

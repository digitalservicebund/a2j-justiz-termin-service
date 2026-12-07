import { describe, expect, it } from "vitest";

import {
  DEFAULT_RESPONSE_WORKING_DAYS,
  parseResponseWorkingDays,
  responseWorkingDays,
} from "./response-deadline.ts";

const PROBLEM = "Bitte geben Sie eine Zahl zwischen 0 und 60 ein.";

describe("parseResponseWorkingDays", () => {
  it.each([
    ["0", 0],
    ["5", 5],
    ["60", 60],
    [" 12 ", 12],
    ["007", 7],
  ])("accepts %j", (value, days) => {
    expect(parseResponseWorkingDays(value)).toEqual({ days });
  });

  it.each(["-1", "61", "5.5", "5,5", "", "   ", "abc", "5 Tage", "1e1", "+5", "1000", "99999"])(
    "rejects %j",
    (value) => {
      expect(parseResponseWorkingDays(value)).toEqual({ problem: PROBLEM });
    },
  );
});

describe("responseWorkingDays", () => {
  it("is 5 for a judge without a row", () => {
    expect(DEFAULT_RESPONSE_WORKING_DAYS).toBe(5);
    expect(responseWorkingDays(undefined)).toBe(5);
  });

  it("takes what the judge chose, also 0", () => {
    expect(responseWorkingDays({ response_working_days: 12 })).toBe(12);
    expect(responseWorkingDays({ response_working_days: 0 })).toBe(0);
  });
});

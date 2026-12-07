// @vitest-environment node
import { describe, expect, it } from "vitest";

import { beforeDeadline, deadlineDayOf, proposeResponseDeadline } from "./response-deadline.server";

const BAYERN = "D2000"; // Oberlandesgericht München
const BERLIN = "F1101";
// A code the data does not place: a local holiday there only possibly holds.
const UNPLACED = "D9999";

describe("proposeResponseDeadline", () => {
  const monday = new Date("2026-12-07T10:00:00+01:00");

  it("adds the working days to today", () => {
    expect(proposeResponseDeadline(BERLIN, 5, monday)).toBe("2026-12-14");
    expect(proposeResponseDeadline(BERLIN, 1, monday)).toBe("2026-12-08");
  });

  it("is today for 0 working days", () => {
    expect(proposeResponseDeadline(BERLIN, 0, monday)).toBe("2026-12-07");
  });

  it("starts from today in Berlin, not in UTC", () => {
    // 00:30 on Tuesday 8 December in Berlin is still Monday 7 December in UTC.
    const afterMidnight = new Date("2026-12-07T23:30:00Z");
    expect(proposeResponseDeadline(BERLIN, 1, afterMidnight)).toBe("2026-12-09");
  });

  it("skips the holidays that hold in every Bundesland", () => {
    const tuesday = new Date("2026-12-22T10:00:00+01:00");
    // Fri 25, Sat 26 (both holidays) and the weekend are skipped.
    expect(proposeResponseDeadline(BERLIN, 3, tuesday)).toBe("2026-12-28");
  });

  it("skips a holiday of the Bundesland of the court only", () => {
    // Heilige Drei Könige, Wednesday 6 January 2027, holds in Bayern.
    const tuesday = new Date("2027-01-05T10:00:00+01:00");
    expect(proposeResponseDeadline(BAYERN, 1, tuesday)).toBe("2027-01-07");
    expect(proposeResponseDeadline(BERLIN, 1, tuesday)).toBe("2027-01-06");
  });

  it("counts only the nationwide holidays without a court", () => {
    const tuesday = new Date("2027-01-05T10:00:00+01:00");
    expect(proposeResponseDeadline(null, 1, tuesday)).toBe("2027-01-06");
    expect(proposeResponseDeadline(undefined, 1, tuesday)).toBe("2027-01-06");
  });

  it("counts a holiday that only possibly holds at the court as one", () => {
    // Mariä Himmelfahrt, Tuesday 15 August 2028.
    const monday = new Date("2028-08-14T10:00:00+02:00");
    expect(proposeResponseDeadline(UNPLACED, 1, monday)).toBe("2028-08-16");
    expect(proposeResponseDeadline(BERLIN, 1, monday)).toBe("2028-08-15");
  });
});

describe("deadlineDayOf", () => {
  it("has nothing to say about a working day", () => {
    expect(deadlineDayOf(BERLIN, "2026-12-07")).toBeNull();
  });

  it("names the weekday of a weekend", () => {
    expect(deadlineDayOf(BERLIN, "2026-12-05")).toEqual({ weekend: "Samstag" });
    expect(deadlineDayOf(BERLIN, "2026-12-06")).toEqual({ weekend: "Sonntag" });
  });

  it("names a holiday at the court", () => {
    expect(deadlineDayOf(BAYERN, "2027-01-06")).toEqual({
      holiday: { name: "Heilige Drei Könige", certain: true },
    });
    expect(deadlineDayOf(BERLIN, "2027-01-06")).toBeNull();
  });

  it("names a holiday only possibly at the court as uncertain", () => {
    expect(deadlineDayOf(UNPLACED, "2028-08-15")).toEqual({
      holiday: { name: "Mariä Himmelfahrt", certain: false },
    });
  });

  it("prefers the holiday over the weekend", () => {
    // Saturday 26 December 2026 is the second Christmas holiday.
    expect(deadlineDayOf(BERLIN, "2026-12-26")).toMatchObject({ holiday: { certain: true } });
  });
});

describe("beforeDeadline", () => {
  it("is true for a slot on the deadline day or earlier", () => {
    expect(beforeDeadline(new Date("2026-11-30T08:00:00Z"), "2026-11-30")).toBe(true);
    expect(beforeDeadline(new Date("2026-11-20T08:00:00Z"), "2026-11-30")).toBe(true);
  });

  it("is false for a slot after the deadline day", () => {
    expect(beforeDeadline(new Date("2026-12-01T08:00:00Z"), "2026-11-30")).toBe(false);
  });

  it("is false without a deadline", () => {
    expect(beforeDeadline(new Date("2026-11-20T08:00:00Z"), null)).toBe(false);
  });
});

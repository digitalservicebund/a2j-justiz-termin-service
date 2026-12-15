import { describe, expect, it } from "vitest";

import {
  absenceMessages,
  compareAbsences,
  emptyDayInput,
  isAbsenceKind,
  kindOf,
  MAX_ABSENCES,
  parseDay,
  sitzungstageWithHours,
  toDayInput,
  validateAbsence,
} from "./absence.ts";

// 23:30 UTC on 7 December is already 8 December in Berlin.
const now = Temporal.Instant.from("2026-12-07T23:30:00Z");
const plain = (value: string) => Temporal.PlainDate.from(value);
const day = (value: string) => toDayInput(plain(value));

describe("parseDay", () => {
  it("reads a date that exists, with or without leading zeros", () => {
    expect(parseDay({ day: "9", month: "2", year: "2027" })).toEqual(plain("2027-02-09"));
    expect(parseDay({ day: " 09 ", month: "02", year: "2027" })).toEqual(plain("2027-02-09"));
    expect(parseDay({ day: "29", month: "02", year: "2028" })).toEqual(plain("2028-02-29"));
  });

  it("refuses dates that do not exist, and anything that is no date", () => {
    expect(parseDay({ day: "29", month: "02", year: "2027" })).toBeNull();
    expect(parseDay({ day: "1", month: "13", year: "2027" })).toBeNull();
    expect(parseDay({ day: "1", month: "1", year: "27" })).toBeNull();
    expect(parseDay({ day: "x", month: "1", year: "2027" })).toBeNull();
    expect(parseDay(emptyDayInput)).toBeNull();
  });

  it("turns back into the parts the form shows", () => {
    expect(toDayInput(plain("2027-02-09"))).toEqual({ day: "09", month: "02", year: "2027" });
  });
});

describe("kinds", () => {
  it("are a single day or a range", () => {
    expect(isAbsenceKind("tag")).toBe(true);
    expect(isAbsenceKind("zeitraum")).toBe(true);
    expect(isAbsenceKind("woche")).toBe(false);
    expect(isAbsenceKind(null)).toBe(false);
  });

  it("follow the stored days", () => {
    expect(kindOf({ start: plain("2027-02-19"), end: plain("2027-02-19") })).toBe("tag");
    expect(kindOf({ start: plain("2027-02-01"), end: plain("2027-02-07") })).toBe("zeitraum");
  });
});

describe("validateAbsence", () => {
  const options = { now, others: 0 };

  it("takes a single day from today on, in Berlin", () => {
    expect(
      validateAbsence(
        { start: day("2026-12-08"), end: emptyDayInput },
        { ...options, kind: "tag" },
      ),
    ).toEqual({ success: true, days: { start: plain("2026-12-08"), end: plain("2026-12-08") } });
  });

  it("ignores the end of a single day", () => {
    expect(
      validateAbsence(
        { start: day("2027-02-19"), end: day("2027-01-01") },
        { ...options, kind: "tag" },
      ),
    ).toEqual({ success: true, days: { start: plain("2027-02-19"), end: plain("2027-02-19") } });
  });

  it("takes a range, also one that ends on its start day", () => {
    expect(
      validateAbsence(
        { start: day("2026-12-22"), end: day("2027-01-10") },
        { ...options, kind: "zeitraum" },
      ),
    ).toEqual({ success: true, days: { start: plain("2026-12-22"), end: plain("2027-01-10") } });
    expect(
      validateAbsence(
        { start: day("2027-02-19"), end: day("2027-02-19") },
        { ...options, kind: "zeitraum" },
      ),
    ).toEqual({ success: true, days: { start: plain("2027-02-19"), end: plain("2027-02-19") } });
  });

  it("refuses a missing or invalid date", () => {
    expect(
      validateAbsence({ start: emptyDayInput, end: emptyDayInput }, { ...options, kind: "tag" }),
    ).toEqual({ success: false, errors: { start: absenceMessages.date } });
    expect(
      validateAbsence(
        { start: { day: "31", month: "02", year: "2027" }, end: emptyDayInput },
        { ...options, kind: "zeitraum" },
      ),
    ).toEqual({
      success: false,
      errors: { start: absenceMessages.startDate, end: absenceMessages.endDate },
    });
  });

  it("refuses a day before today in Berlin", () => {
    expect(
      validateAbsence(
        { start: day("2026-12-07"), end: emptyDayInput },
        { ...options, kind: "tag" },
      ),
    ).toEqual({ success: false, errors: { start: absenceMessages.pastDate } });
    expect(
      validateAbsence(
        { start: day("2026-12-01"), end: day("2026-12-20") },
        { ...options, kind: "zeitraum" },
      ),
    ).toEqual({ success: false, errors: { start: absenceMessages.pastStart } });
  });

  it("refuses an end before the start", () => {
    expect(
      validateAbsence(
        { start: day("2027-01-10"), end: day("2026-12-22") },
        { ...options, kind: "zeitraum" },
      ),
    ).toEqual({ success: false, errors: { end: absenceMessages.endBeforeStart } });
  });

  it(`refuses more than ${MAX_ABSENCES} Abwesenheiten`, () => {
    const input = { start: day("2027-02-19"), end: emptyDayInput };
    expect(validateAbsence(input, { now, kind: "tag", others: MAX_ABSENCES - 1 }).success).toBe(
      true,
    );
    expect(validateAbsence(input, { now, kind: "tag", others: MAX_ABSENCES })).toEqual({
      success: false,
      errors: { form: absenceMessages.tooMany },
    });
  });
});

describe("compareAbsences", () => {
  it("sorts by start, then by end", () => {
    const sorted = [
      { start: plain("2027-02-19"), end: plain("2027-02-19") },
      { start: plain("2026-12-22"), end: plain("2027-01-10") },
      { start: plain("2026-12-22"), end: plain("2026-12-23") },
    ].sort(compareAbsences);
    expect(sorted).toEqual([
      { start: plain("2026-12-22"), end: plain("2026-12-23") },
      { start: plain("2026-12-22"), end: plain("2027-01-10") },
      { start: plain("2027-02-19"), end: plain("2027-02-19") },
    ]);
  });
});

const at = (hour: number, minute = 0) => new Temporal.PlainTime(hour, minute);

describe("sitzungstageWithHours", () => {
  it("gives every Sitzungstag its own hours, else the general ones, by weekday", () => {
    expect(
      sitzungstageWithHours({
        hours: { start: at(8, 30), end: at(16, 30) },
        sitzungstage: [
          { weekday: 4, hours: { start: at(9, 30), end: at(17) } },
          { weekday: 2, hours: null },
        ],
      }),
    ).toEqual([
      { weekday: 2, hours: { start: at(8, 30), end: at(16, 30) } },
      { weekday: 4, hours: { start: at(9, 30), end: at(17) } },
    ]);
  });

  it("has no hours where the judge gave none, and nothing without Sitzungstage", () => {
    expect(
      sitzungstageWithHours({ hours: null, sitzungstage: [{ weekday: 1, hours: null }] }),
    ).toEqual([{ weekday: 1, hours: null }]);
    expect(
      sitzungstageWithHours({ hours: { start: at(8), end: at(12) }, sitzungstage: [] }),
    ).toEqual([]);
  });
});

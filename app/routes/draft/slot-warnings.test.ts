import { describe, expect, it } from "vitest";

import type { SitzungstagEntry } from "~/core/domain/sitzungstag";

import { slotFingerprint, slotWarnings } from "./slot-warnings";

const on = (...weekdays: Array<SitzungstagEntry["weekday"]>): SitzungstagEntry[] =>
  weekdays.map((weekday) => ({ weekday, hours: null }));

const weihnachtstag = { name: "1. Weihnachtstag", certain: true, nationwide: true };

// 25 December 2026 is a Friday, 28 December 2026 a Monday.
describe("slotWarnings", () => {
  it("warns about nothing on a Sitzungstag that is no holiday", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-28"), {
        holiday: undefined,
        sitzungstage: on(1),
      }),
    ).toEqual([]);
  });

  it("does not warn about Sitzungstage when the judge has none", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-28"), { holiday: undefined, sitzungstage: [] }),
    ).toEqual([]);
  });

  it("warns about a slot before the Rückmeldedatum ends", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-28"), {
        holiday: undefined,
        sitzungstage: on(1),
        beforeDeadline: true,
      }),
    ).toEqual([
      "Der 28. Dezember 2026 liegt vor dem Ende des Rückmeldedatums. Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet.",
    ]);
  });

  it("names a nationwide holiday", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-25"), {
        holiday: weihnachtstag,
        sitzungstage: [],
      }),
    ).toEqual(["Am 25. Dezember 2026 ist bundesweiter Feiertag (1. Weihnachtstag)."]);
  });

  it("names a holiday of the court's Land, and one that only possibly holds there", () => {
    const fronleichnam = { name: "Fronleichnam", nationwide: false };
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-06-04"), {
        holiday: { ...fronleichnam, certain: true },
        sitzungstage: [],
      }),
    ).toEqual(["Am 4. Juni 2026 ist Feiertag am Gericht (Fronleichnam)."]);
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-06-04"), {
        holiday: { ...fronleichnam, certain: false },
        sitzungstage: [],
      }),
    ).toEqual(["Am 4. Juni 2026 ist möglicherweise Feiertag am Gericht (Fronleichnam)."]);
  });

  it("names the weekday and the judge's one Sitzungstag", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-25"), {
        holiday: undefined,
        sitzungstage: on(1),
      }),
    ).toEqual(["Der 25. Dezember 2026 ist ein Freitag. Ihr Sitzungstag ist der Montag."]);
  });

  it("lists several Sitzungstage in weekday order", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-25"), {
        holiday: undefined,
        sitzungstage: on(4, 2),
      }),
    ).toEqual([
      "Der 25. Dezember 2026 ist ein Freitag. Ihre Sitzungstage sind Dienstag und Donnerstag.",
    ]);
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-29"), {
        holiday: undefined,
        sitzungstage: on(5, 1, 3),
      }),
    ).toEqual([
      "Der 29. Dezember 2026 ist ein Dienstag. Ihre Sitzungstage sind Montag, Mittwoch und Freitag.",
    ]);
  });

  it("warns about a weekend day when the judge has Sitzungstage", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-26"), {
        holiday: undefined,
        sitzungstage: on(1),
      }),
    ).toEqual(["Der 26. Dezember 2026 ist ein Samstag. Ihr Sitzungstag ist der Montag."]);
  });

  it("gives both reasons, the holiday first", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-25"), {
        holiday: weihnachtstag,
        sitzungstage: on(2, 4),
      }),
    ).toEqual([
      "Am 25. Dezember 2026 ist bundesweiter Feiertag (1. Weihnachtstag).",
      "Der 25. Dezember 2026 ist ein Freitag. Ihre Sitzungstage sind Dienstag und Donnerstag.",
    ]);
  });

  it("warns about a holiday that falls on a Sitzungstag", () => {
    expect(
      slotWarnings(Temporal.PlainDate.from("2026-12-25"), {
        holiday: weihnachtstag,
        sitzungstage: on(5),
      }),
    ).toEqual(["Am 25. Dezember 2026 ist bundesweiter Feiertag (1. Weihnachtstag)."]);
  });
});

describe("slotFingerprint", () => {
  it("names the day and both times", () => {
    expect(
      slotFingerprint({
        day: Temporal.PlainDate.from("2026-12-25"),
        start: Temporal.PlainTime.from("08:00"),
        end: Temporal.PlainTime.from("17:30"),
      }),
    ).toBe("2026-12-25T08:00/17:30");
  });
});

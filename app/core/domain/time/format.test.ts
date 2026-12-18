import { describe, expect, it } from "vitest";

import {
  formatCalendarDate,
  formatCalendarDay,
  formatDaySpan,
  formatDayWithoutWeekday,
  formatDayWithWeekday,
  formatInstant,
  formatIsoWeekday,
  formatIsoWeekdays,
  formatTimeOfDay,
  formatRange,
  formatResponseDeadline,
  formatRangeLong,
  formatSynchronizedAt,
  formatDateTime,
  formatFileTimestamp,
  formatTime,
  formatWeekday,
  formatWeekdayOfCalendarDay,
} from "./format.ts";

const day = (value: string) => Temporal.PlainDate.from(value);

// 15:30 to 18:00 Berlin time in September.
const range = {
  start: Temporal.Instant.from("2026-09-17T13:30:00Z"),
  end: Temporal.Instant.from("2026-09-17T16:00:00Z"),
};

describe("formatters", () => {
  it("show instants in German and Berlin time", () => {
    expect(formatDayWithoutWeekday(range.start)).toBe("17. September 2026");
    expect(formatDayWithWeekday(range.start)).toBe("Donnerstag, 17. September 2026");
    expect(formatTime(range.start)).toBe("15:30");
    expect(formatWeekday(range.start)).toBe("Donnerstag");
    expect(formatInstant(range.start)).toBe("Donnerstag, 17. September 2026 um 15:30");
  });

  it("name the ISO weekdays in German", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(formatIsoWeekday)).toEqual([
      "Montag",
      "Dienstag",
      "Mittwoch",
      "Donnerstag",
      "Freitag",
      "Samstag",
      "Sonntag",
    ]);
  });

  it("show a time without a date with two-digit hours and minutes", () => {
    expect(formatTimeOfDay(Temporal.PlainTime.from("09:00"))).toBe("09:00");
    expect(formatTimeOfDay(Temporal.PlainTime.from("17:05"))).toBe("17:05");
  });

  it("move an instant just before midnight UTC to the next Berlin day", () => {
    const instant = Temporal.Instant.from("2026-09-17T22:30:00Z");
    expect(formatDayWithoutWeekday(instant)).toBe("18. September 2026");
    expect(formatDayWithWeekday(instant)).toBe("Freitag, 18. September 2026");
    expect(formatWeekday(instant)).toBe("Freitag");
    expect(formatTime(instant)).toBe("00:30");
  });

  it("show winter and summer time", () => {
    expect(formatTime(Temporal.Instant.from("2026-01-05T08:00:00Z"))).toBe("09:00");
    expect(formatTime(Temporal.Instant.from("2026-09-17T07:00:00Z"))).toBe("09:00");
  });

  it("show the time of a synchronization with seconds and zone", () => {
    expect(formatSynchronizedAt(Temporal.Instant.from("2026-09-17T07:00:05Z"))).toBe(
      "17. September 2026 um 09:00:05 MESZ",
    );
  });

  it("keep a calendar date on its day", () => {
    expect(formatCalendarDate(day("2026-09-17"))).toBe("Donnerstag, 17. September 2026");
    expect(formatCalendarDate(day("2027-01-01"))).toBe("Freitag, 1. Januar 2027");
  });

  it("name a Berlin day and its weekday without moving it to another day", () => {
    expect(formatCalendarDay(day("2026-12-25"))).toBe("25. Dezember 2026");
    expect(formatWeekdayOfCalendarDay(day("2026-12-25"))).toBe("Freitag");
    expect(formatCalendarDay(day("2027-01-01"))).toBe("1. Januar 2027");
  });
});

describe("formatRangeLong and formatRange", () => {
  it("name the day once for a range within a day", () => {
    expect(formatRangeLong(range)).toBe("Donnerstag, 17. September 2026 von 15:30 bis 18:00");
    expect(formatRange(range)).toBe("Donnerstag, 17.09.2026, 15:30 bis 18:00 Uhr");
  });

  it("name both days when the range ends after midnight in Berlin", () => {
    // 23:00 to 01:00 Berlin time.
    const overMidnight = {
      start: Temporal.Instant.from("2026-09-17T21:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T23:00:00Z"),
    };
    expect(formatRangeLong(overMidnight)).toBe(
      "Donnerstag, 17. September 2026 von 23:00 bis Freitag, 18. September 2026, 01:00",
    );
    expect(formatRange(overMidnight)).toBe(
      "Donnerstag, 17.09.2026, 23:00 bis Freitag, 18.09.2026, 01:00 Uhr",
    );
  });

  it("keep a range that ends at 23:59 Berlin time on one day, though its UTC end is the same day", () => {
    const lateEvening = {
      start: Temporal.Instant.from("2026-12-31T21:00:00Z"),
      end: Temporal.Instant.from("2026-12-31T22:59:00Z"),
    };
    expect(formatRangeLong(lateEvening)).toBe("Donnerstag, 31. Dezember 2026 von 22:00 bis 23:59");
  });
});

describe("formatResponseDeadline", () => {
  it("names the weekday and ends the day at 23:59", () => {
    expect(formatResponseDeadline(day("2026-11-30"))).toBe("Montag, 30. November 2026, 23:59 Uhr");
    expect(formatResponseDeadline(day("2027-01-01"))).toBe("Freitag, 1. Januar 2027, 23:59 Uhr");
  });

  it("does not move the day across the clock change", () => {
    expect(formatResponseDeadline(day("2026-03-29"))).toBe("Sonntag, 29. März 2026, 23:59 Uhr");
    expect(formatResponseDeadline(day("2026-10-25"))).toBe("Sonntag, 25. Oktober 2026, 23:59 Uhr");
  });
});

describe("formatDaySpan", () => {
  it("names a single day once", () => {
    expect(formatDaySpan(day("2027-02-19"), day("2027-02-19"))).toBe("19. Februar 2027");
  });

  it("names the month and year only once where the days share them", () => {
    expect(formatDaySpan(day("2027-02-01"), day("2027-02-07"))).toBe("1. bis 7. Februar 2027");
    expect(formatDaySpan(day("2027-01-27"), day("2027-02-03"))).toBe(
      "27. Januar bis 3. Februar 2027",
    );
    expect(formatDaySpan(day("2026-12-22"), day("2027-01-10"))).toBe(
      "22. Dezember 2026 bis 10. Januar 2027",
    );
  });

  it("does not move a day across the clock change", () => {
    expect(formatDaySpan(day("2026-03-29"), day("2026-10-25"))).toBe(
      "29. März bis 25. Oktober 2026",
    );
  });
});

describe("formatIsoWeekdays", () => {
  it("says what happens on every such weekday", () => {
    expect([1, 2, 3, 4, 5].map(formatIsoWeekdays)).toEqual([
      "Montags",
      "Dienstags",
      "Mittwochs",
      "Donnerstags",
      "Freitags",
    ]);
  });
});

describe("formatDateTime and formatFileTimestamp", () => {
  it.each([
    // Summer time: UTC+2.
    ["2026-09-17T07:05:00Z", "17.09.2026, 09:05 Uhr", "2026-09-17-09-05"],
    // Winter time: UTC+1.
    ["2026-12-18T13:30:00Z", "18.12.2026, 14:30 Uhr", "2026-12-18-14-30"],
    // Shortly after midnight in Berlin, the UTC day is still the day before.
    ["2026-12-31T23:15:00Z", "01.01.2027, 00:15 Uhr", "2027-01-01-00-15"],
  ])("%s is %s, or %s in a file name", (iso, dateTime, fileTimestamp) => {
    const instant = Temporal.Instant.from(iso);
    expect(formatDateTime(instant)).toBe(dateTime);
    expect(formatFileTimestamp(instant)).toBe(fileTimestamp);
  });
});

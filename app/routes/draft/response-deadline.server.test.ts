// @vitest-environment node
import { describe, expect, it } from "vitest";

import { beforeDeadline, deadlineDayOf, proposeResponseDeadline } from "./response-deadline.server";

const BAYERN = "D2000"; // Oberlandesgericht München
const BERLIN = "F1101";
// A code the data does not place: a local holiday there only possibly holds.
const UNPLACED = "D9999";

describe("proposeResponseDeadline", () => {
  const monday = Temporal.Instant.from("2026-12-07T10:00:00+01:00");

  it("counts today as the first working day", () => {
    expect(proposeResponseDeadline(BERLIN, 1, monday)).toEqual(
      Temporal.PlainDate.from("2026-12-07"),
    );
    expect(proposeResponseDeadline(BERLIN, 5, monday)).toEqual(
      Temporal.PlainDate.from("2026-12-11"),
    );
    // Tuesday the 8th with 3 working days is Thursday the 10th.
    const tuesday = Temporal.Instant.from("2026-12-08T10:00:00+01:00");
    expect(proposeResponseDeadline(BERLIN, 3, tuesday)).toEqual(
      Temporal.PlainDate.from("2026-12-10"),
    );
  });

  it("counts today whatever the time of day", () => {
    const evening = Temporal.Instant.from("2026-12-07T19:00:00+01:00");
    expect(proposeResponseDeadline(BERLIN, 1, evening)).toEqual(
      Temporal.PlainDate.from("2026-12-07"),
    );
  });

  it("starts from today in Berlin, not in UTC", () => {
    // 00:30 on Tuesday 8 December in Berlin is still Monday 7 December in UTC.
    const afterMidnight = Temporal.Instant.from("2026-12-07T23:30:00Z");
    expect(proposeResponseDeadline(BERLIN, 1, afterMidnight)).toEqual(
      Temporal.PlainDate.from("2026-12-08"),
    );
  });

  it("does not count today on a weekend", () => {
    const saturday = Temporal.Instant.from("2026-12-05T10:00:00+01:00");
    expect(proposeResponseDeadline(BERLIN, 1, saturday)).toEqual(
      Temporal.PlainDate.from("2026-12-07"),
    );
  });

  it("does not count today on a holiday at the court", () => {
    // Heilige Drei Könige, Wednesday 6 January 2027, holds in Bayern but not in Berlin.
    const wednesday = Temporal.Instant.from("2027-01-06T10:00:00+01:00");
    expect(proposeResponseDeadline(BAYERN, 1, wednesday)).toEqual(
      Temporal.PlainDate.from("2027-01-07"),
    );
    expect(proposeResponseDeadline(BERLIN, 1, wednesday)).toEqual(
      Temporal.PlainDate.from("2027-01-06"),
    );
  });

  it("skips the holidays that hold in every Bundesland", () => {
    const wednesday = Temporal.Instant.from("2026-12-23T10:00:00+01:00");
    // Wed 23 and Thu 24 count; Fri 25, Sat 26 (both holidays) and the weekend are skipped.
    expect(proposeResponseDeadline(BERLIN, 3, wednesday)).toEqual(
      Temporal.PlainDate.from("2026-12-28"),
    );
  });

  it("skips a holiday of the Bundesland of the court only", () => {
    const tuesday = Temporal.Instant.from("2027-01-05T10:00:00+01:00");
    expect(proposeResponseDeadline(BAYERN, 2, tuesday)).toEqual(
      Temporal.PlainDate.from("2027-01-07"),
    );
    expect(proposeResponseDeadline(BERLIN, 2, tuesday)).toEqual(
      Temporal.PlainDate.from("2027-01-06"),
    );
  });

  it("counts only the nationwide holidays without a court", () => {
    const tuesday = Temporal.Instant.from("2027-01-05T10:00:00+01:00");
    expect(proposeResponseDeadline(null, 2, tuesday)).toEqual(
      Temporal.PlainDate.from("2027-01-06"),
    );
    expect(proposeResponseDeadline(undefined, 2, tuesday)).toEqual(
      Temporal.PlainDate.from("2027-01-06"),
    );
  });

  it("counts a holiday that only possibly holds at the court as one", () => {
    // Mariä Himmelfahrt, Tuesday 15 August 2028.
    const monday = Temporal.Instant.from("2028-08-14T10:00:00+02:00");
    expect(proposeResponseDeadline(UNPLACED, 2, monday)).toEqual(
      Temporal.PlainDate.from("2028-08-16"),
    );
    expect(proposeResponseDeadline(BERLIN, 2, monday)).toEqual(
      Temporal.PlainDate.from("2028-08-15"),
    );
  });

  it("refuses 0 working days", () => {
    expect(() => proposeResponseDeadline(BERLIN, 0, monday)).toThrow(RangeError);
  });
});

describe("deadlineDayOf", () => {
  it("has nothing to say about a working day", () => {
    expect(deadlineDayOf(BERLIN, Temporal.PlainDate.from("2026-12-07"))).toBeNull();
  });

  it("names the weekday of a weekend", () => {
    expect(deadlineDayOf(BERLIN, Temporal.PlainDate.from("2026-12-05"))).toEqual({
      weekend: "Samstag",
    });
    expect(deadlineDayOf(BERLIN, Temporal.PlainDate.from("2026-12-06"))).toEqual({
      weekend: "Sonntag",
    });
  });

  it("names a holiday at the court", () => {
    expect(deadlineDayOf(BAYERN, Temporal.PlainDate.from("2027-01-06"))).toEqual({
      holiday: { name: "Heilige Drei Könige", certain: true },
    });
    expect(deadlineDayOf(BERLIN, Temporal.PlainDate.from("2027-01-06"))).toBeNull();
  });

  it("names a holiday only possibly at the court as uncertain", () => {
    expect(deadlineDayOf(UNPLACED, Temporal.PlainDate.from("2028-08-15"))).toEqual({
      holiday: { name: "Mariä Himmelfahrt", certain: false },
    });
  });

  it("prefers the holiday over the weekend", () => {
    // Saturday 26 December 2026 is the second Christmas holiday.
    expect(deadlineDayOf(BERLIN, Temporal.PlainDate.from("2026-12-26"))).toMatchObject({
      holiday: { certain: true },
    });
  });
});

describe("beforeDeadline", () => {
  it("is true for a slot on the deadline day or earlier", () => {
    expect(
      beforeDeadline(
        Temporal.Instant.from("2026-11-30T08:00:00Z"),
        Temporal.PlainDate.from("2026-11-30"),
      ),
    ).toBe(true);
    expect(
      beforeDeadline(
        Temporal.Instant.from("2026-11-20T08:00:00Z"),
        Temporal.PlainDate.from("2026-11-30"),
      ),
    ).toBe(true);
  });

  it("is false for a slot after the deadline day", () => {
    expect(
      beforeDeadline(
        Temporal.Instant.from("2026-12-01T08:00:00Z"),
        Temporal.PlainDate.from("2026-11-30"),
      ),
    ).toBe(false);
  });

  it("is false without a deadline", () => {
    expect(beforeDeadline(Temporal.Instant.from("2026-11-20T08:00:00Z"), null)).toBe(false);
  });
});

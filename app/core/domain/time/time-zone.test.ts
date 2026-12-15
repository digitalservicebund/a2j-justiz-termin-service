import { describe, expect, it } from "vitest";

import { berlinDay, berlinInstant, checkBerlinTime, inBerlin, TIME_ZONE } from "./time-zone.ts";

const at = (iso: string) => Temporal.PlainDateTime.from(iso);

describe("inBerlin", () => {
  it("shows an instant as Berlin wall-clock time, whatever the day in UTC is", () => {
    expect(inBerlin(Temporal.Instant.from("2026-09-16T22:30:00Z")).toPlainDateTime()).toEqual(
      at("2026-09-17T00:30"),
    );
    expect(inBerlin(Temporal.Instant.from("2026-12-31T23:00:00Z")).toPlainDateTime()).toEqual(
      at("2027-01-01T00:00"),
    );
  });

  it("is in the Berlin time zone", () => {
    expect(inBerlin(Temporal.Instant.from("2026-01-05T08:00:00Z")).timeZoneId).toBe(TIME_ZONE);
  });
});

describe("berlinDay", () => {
  it.each([
    // Summer time, UTC+2: Berlin is already on the next day from 22:00 UTC.
    ["2026-06-30T21:59:00Z", "2026-06-30"],
    ["2026-06-30T22:00:00Z", "2026-07-01"],
    ["2026-06-30T23:30:00Z", "2026-07-01"],
    // Winter time, UTC+1: from 23:00 UTC.
    ["2026-12-31T22:59:00Z", "2026-12-31"],
    ["2026-12-31T23:00:00Z", "2027-01-01"],
  ])("puts %s on %s", (instant, day) => {
    expect(berlinDay(Temporal.Instant.from(instant))).toEqual(Temporal.PlainDate.from(day));
  });

  it("is not the UTC day shortly after midnight in Berlin", () => {
    // 00:30 in Berlin is 22:30 UTC the day before.
    expect(berlinDay(Temporal.Instant.from("2026-09-17T22:30:00Z"))).toEqual(
      Temporal.PlainDate.from("2026-09-18"),
    );
  });
});

describe("berlinInstant", () => {
  it("reads winter times as UTC+1 and summer times as UTC+2", () => {
    expect(berlinInstant(at("2026-01-05T09:00")).toString()).toBe("2026-01-05T08:00:00Z");
    expect(berlinInstant(at("2026-09-17T09:00")).toString()).toBe("2026-09-17T07:00:00Z");
  });

  it.each([
    ["2026-09-17T00:00", "2026-09-16T22:00:00Z"],
    ["2026-09-17T00:30", "2026-09-16T22:30:00Z"],
    ["2026-09-17T23:59", "2026-09-17T21:59:00Z"],
    ["2026-12-31T00:00", "2026-12-30T23:00:00Z"],
    ["2026-12-31T23:59", "2026-12-31T22:59:00Z"],
  ])("handles times around midnight (%s)", (dateTime, iso) => {
    expect(berlinInstant(at(dateTime)).toString()).toBe(iso);
  });

  it("uses the right offset on both sides of the change to summer time (2027-03-28)", () => {
    expect(berlinInstant(at("2027-03-28T01:59")).toString()).toBe("2027-03-28T00:59:00Z");
    expect(berlinInstant(at("2027-03-28T03:00")).toString()).toBe("2027-03-28T01:00:00Z");
  });

  it("uses the right offset on both sides of the change to winter time (2026-10-25)", () => {
    expect(berlinInstant(at("2026-10-25T01:59")).toString()).toBe("2026-10-24T23:59:00Z");
    expect(berlinInstant(at("2026-10-25T03:00")).toString()).toBe("2026-10-25T02:00:00Z");
  });

  it("refuses times that do not name exactly one instant", () => {
    expect(() => berlinInstant(at("2027-03-28T02:30"))).toThrow(RangeError);
    expect(() => berlinInstant(at("2026-10-25T02:30"))).toThrow(RangeError);
  });

  it("round-trips with inBerlin around midnight and the changes", () => {
    for (const dateTime of [
      at("2026-09-17T00:00"),
      at("2026-09-17T23:59"),
      at("2027-03-28T03:00"),
      at("2026-10-25T03:00"),
    ]) {
      expect(inBerlin(berlinInstant(dateTime)).toPlainDateTime()).toEqual(dateTime);
    }
  });
});

describe("checkBerlinTime", () => {
  it("accepts ordinary times", () => {
    expect(checkBerlinTime(at("2026-09-17T09:00"))).toBe("ok");
    expect(checkBerlinTime(at("2026-09-17T00:00"))).toBe("ok");
    expect(checkBerlinTime(at("2026-09-17T23:59"))).toBe("ok");
  });

  it("finds the hour that the change to summer time skips", () => {
    expect(checkBerlinTime(at("2027-03-28T01:59"))).toBe("ok");
    expect(checkBerlinTime(at("2027-03-28T02:00"))).toBe("skipped");
    expect(checkBerlinTime(at("2027-03-28T02:30"))).toBe("skipped");
    expect(checkBerlinTime(at("2027-03-28T02:59"))).toBe("skipped");
    expect(checkBerlinTime(at("2027-03-28T03:00"))).toBe("ok");
  });

  it("finds the hour that the change to winter time repeats", () => {
    expect(checkBerlinTime(at("2026-10-25T01:59"))).toBe("ok");
    expect(checkBerlinTime(at("2026-10-25T02:00"))).toBe("repeated");
    expect(checkBerlinTime(at("2026-10-25T02:30"))).toBe("repeated");
    expect(checkBerlinTime(at("2026-10-25T02:59"))).toBe("repeated");
    expect(checkBerlinTime(at("2026-10-25T03:00"))).toBe("ok");
  });
});

describe("checkBerlinTime and berlinInstant", () => {
  // They have to agree on every minute of the days with a clock change, and on the days around
  // them.
  it.each(["2026-03-29", "2026-10-25", "2027-03-28", "2027-10-31", "2026-06-15", "2026-12-31"])(
    "agree on every minute of %s",
    (day) => {
      const disagreements: string[] = [];
      for (let minuteOfDay = 0; minuteOfDay < 24 * 60; minuteOfDay += 1) {
        const dateTime = Temporal.PlainDate.from(day).toPlainDateTime({
          hour: Math.floor(minuteOfDay / 60),
          minute: minuteOfDay % 60,
        });
        let converts = true;
        try {
          berlinInstant(dateTime);
        } catch {
          converts = false;
        }
        if ((checkBerlinTime(dateTime) === "ok") !== converts) {
          disagreements.push(dateTime.toString());
        }
      }
      expect(disagreements).toEqual([]);
    },
  );
});

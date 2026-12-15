import { describe, expect, it } from "vitest";

import {
  dayFromSql,
  dayToSql,
  instantFromSql,
  instantToSql,
  timeFromSql,
  timeToSql,
} from "./sql.ts";

describe("dayFromSql", () => {
  it("reads the text of a date column", () => {
    expect(dayFromSql("2026-11-30")).toEqual(Temporal.PlainDate.from("2026-11-30"));
  });

  it("passes null through", () => {
    expect(dayFromSql(null)).toBeNull();
  });

  it("refuses text that is no day", () => {
    expect(() => dayFromSql("2027-02-31")).toThrow(RangeError);
    expect(() => dayFromSql("not a day")).toThrow(RangeError);
  });
});

describe("dayToSql", () => {
  it("writes the day as YYYY-MM-DD", () => {
    expect(dayToSql(Temporal.PlainDate.from("2026-03-29"))).toBe("2026-03-29");
  });

  it("passes null through", () => {
    expect(dayToSql(null)).toBeNull();
  });

  it("round-trips", () => {
    expect(dayFromSql(dayToSql(Temporal.PlainDate.from("2028-02-29")))).toEqual(
      Temporal.PlainDate.from("2028-02-29"),
    );
  });
});

describe("timeFromSql", () => {
  it("reads a time column as Postgres returns it", () => {
    expect(timeFromSql("09:30:00")).toEqual(Temporal.PlainTime.from("09:30"));
    expect(timeFromSql("17:05")).toEqual(Temporal.PlainTime.from("17:05"));
  });

  it("drops seconds, which are never stored", () => {
    expect(timeFromSql("09:30:45.5")).toEqual(Temporal.PlainTime.from("09:30"));
  });

  it("passes null through", () => {
    expect(timeFromSql(null)).toBeNull();
  });

  it("refuses text that is no time", () => {
    expect(() => timeFromSql("25:00")).toThrow(RangeError);
    expect(() => timeFromSql("not a time")).toThrow(RangeError);
  });
});

describe("timeToSql", () => {
  it("writes hours and minutes as Postgres takes them", () => {
    expect(timeToSql(Temporal.PlainTime.from("09:30"))).toBe("09:30");
    expect(timeToSql(Temporal.PlainTime.from("00:00"))).toBe("00:00");
  });

  it("passes null through", () => {
    expect(timeToSql(null)).toBeNull();
  });

  it("round-trips", () => {
    expect(timeFromSql(timeToSql(Temporal.PlainTime.from("23:59")))).toEqual(
      Temporal.PlainTime.from("23:59"),
    );
  });
});

describe("instantFromSql", () => {
  it("reads the Date that pg returns for a timestamptz column", () => {
    expect(instantFromSql(new Date("2026-09-17T07:30:00Z"))).toEqual(
      Temporal.Instant.from("2026-09-17T07:30:00Z"),
    );
  });

  it("reads the text Postgres sends", () => {
    expect(instantFromSql("2026-09-17T09:30:00+02:00")).toEqual(
      Temporal.Instant.from("2026-09-17T07:30:00Z"),
    );
  });

  it("passes null through", () => {
    expect(instantFromSql(null)).toBeNull();
  });
});

describe("instantToSql", () => {
  it("writes the instant as a Date", () => {
    expect(instantToSql(Temporal.Instant.from("2026-09-17T07:30:00Z"))).toEqual(
      new Date("2026-09-17T07:30:00Z"),
    );
  });

  it("passes null through", () => {
    expect(instantToSql(null)).toBeNull();
  });

  it("round-trips", () => {
    const instant = Temporal.Instant.from("2026-10-25T00:59:00Z");
    expect(instantFromSql(instantToSql(instant))).toEqual(instant);
  });
});

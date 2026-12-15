import { describe, expect, it } from "vitest";

import { dayFromSql, dayToSql } from "./sql.ts";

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

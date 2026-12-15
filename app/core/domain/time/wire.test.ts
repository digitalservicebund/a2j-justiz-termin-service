import { describe, expect, it } from "vitest";

import { dayFromWire, dayToWire } from "./wire.ts";

describe("dayFromWire", () => {
  it("reads the text a loader returned", () => {
    expect(dayFromWire("2026-11-30")).toEqual(Temporal.PlainDate.from("2026-11-30"));
  });

  it("passes null through", () => {
    expect(dayFromWire(null)).toBeNull();
  });

  it("refuses text that is no day", () => {
    expect(() => dayFromWire("2027-02-31")).toThrow(RangeError);
    expect(() => dayFromWire("not a day")).toThrow(RangeError);
  });
});

describe("dayToWire", () => {
  it("writes the day as YYYY-MM-DD", () => {
    expect(dayToWire(Temporal.PlainDate.from("2026-03-29"))).toBe("2026-03-29");
  });

  it("passes null through", () => {
    expect(dayToWire(null)).toBeNull();
  });

  it("round-trips", () => {
    expect(dayFromWire(dayToWire(Temporal.PlainDate.from("2028-02-29")))).toEqual(
      Temporal.PlainDate.from("2028-02-29"),
    );
  });
});

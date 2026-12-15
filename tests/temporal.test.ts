// Tests compare Temporal values with toEqual. Their fields are internal, so these make sure that
// Vitest compares what they hold and does not find any two values of a type equal.
import { describe, expect, it } from "vitest";

describe("Temporal values in assertions", () => {
  it("are equal when they hold the same value", () => {
    expect(Temporal.Instant.from("2026-09-17T07:30:00Z")).toEqual(
      Temporal.Instant.from("2026-09-17T07:30:00Z"),
    );
    expect({ day: Temporal.PlainDate.from("2026-09-17") }).toEqual({
      day: Temporal.PlainDate.from("2026-09-17"),
    });
  });

  it("differ when they hold different values", () => {
    expect(Temporal.Instant.from("2026-09-17T07:30:00Z")).not.toEqual(
      Temporal.Instant.from("2026-09-17T07:31:00Z"),
    );
    expect(Temporal.PlainDate.from("2026-09-17")).not.toEqual(
      Temporal.PlainDate.from("2026-09-18"),
    );
    expect(Temporal.PlainTime.from("09:00")).not.toEqual(Temporal.PlainTime.from("09:30"));
    expect({ start: Temporal.Instant.from("2026-09-17T07:30:00Z") }).not.toEqual({
      start: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    });
  });

  it("differ from the same value of another type", () => {
    expect(Temporal.PlainDate.from("2026-09-17")).not.toEqual(
      Temporal.PlainDateTime.from("2026-09-17T00:00"),
    );
  });
});

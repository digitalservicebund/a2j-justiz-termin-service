import { describe, expect, it } from "vitest";

import {
  describeHours,
  describeSitzungstag,
  emptyHours,
  emptySitzungstag,
  messages,
  parseHoursForm,
  parseSitzungstagForm,
  toHoursInput,
  toSitzungstagInput,
  validateHours,
  validateSitzungstag,
} from "./schema";

const hours = (overrides: Partial<typeof emptyHours> = {}) => ({
  startHour: "09",
  startMinute: "00",
  endHour: "12",
  endMinute: "30",
  ...overrides,
});

const input = (overrides: Partial<typeof emptySitzungstag> = {}) => ({
  weekday: "2",
  ...hours(),
  ...overrides,
});

describe("parseHoursForm", () => {
  it("reads the separate parts, trimmed, and leaves missing ones empty", () => {
    const form = new FormData();
    form.set("startHour", " 8 ");
    expect(parseHoursForm(form)).toEqual({ ...emptyHours, startHour: "8" });
  });

  it("reads the times from the native inputs when their markers say so", () => {
    const form = new FormData();
    form.set("start.format", "native");
    form.set("start", "09:00");
    form.set("end.format", "native");
    form.set("end", " 12:30 ");
    expect(parseHoursForm(form)).toEqual(hours());
  });
});

describe("parseSitzungstagForm", () => {
  it("reads the weekday and the times", () => {
    const form = new FormData();
    form.set("weekday", " 3 ");
    form.set("startHour", "8");
    expect(parseSitzungstagForm(form)).toEqual({
      ...emptySitzungstag,
      weekday: "3",
      startHour: "8",
    });
  });
});

describe("toHoursInput and toSitzungstagInput", () => {
  it("show saved times with two digits", () => {
    expect(
      toHoursInput({
        start: Temporal.PlainTime.from("09:00"),
        end: Temporal.PlainTime.from("16:05"),
      }),
    ).toEqual({
      startHour: "09",
      startMinute: "00",
      endHour: "16",
      endMinute: "05",
    });
    expect(
      toSitzungstagInput({
        weekday: 4,
        hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("16:00") },
      }),
    ).toEqual({
      weekday: "4",
      startHour: "09",
      startMinute: "00",
      endHour: "16",
      endMinute: "00",
    });
  });

  it("leave the times empty without hours", () => {
    expect(toHoursInput(null)).toEqual(emptyHours);
    expect(toSitzungstagInput({ weekday: 1, hours: null })).toEqual({
      ...emptySitzungstag,
      weekday: "1",
    });
  });
});

describe("describeHours and describeSitzungstag", () => {
  it("name the weekday and the times, if any", () => {
    expect(
      describeHours({
        start: Temporal.PlainTime.from("08:30"),
        end: Temporal.PlainTime.from("16:00"),
      }),
    ).toBe("08:30 bis 16:00");
    expect(
      describeSitzungstag({
        weekday: 2,
        hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("12:00") },
      }),
    ).toBe("Dienstag, 09:00 bis 12:00");
    expect(describeSitzungstag({ weekday: 4, hours: null })).toBe("Donnerstag");
  });
});

describe("validateHours", () => {
  it("accepts no hours at all", () => {
    expect(validateHours(emptyHours)).toEqual({ success: true, hours: null });
  });

  it("accepts an end after the start", () => {
    expect(validateHours(hours())).toEqual({
      success: true,
      hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("12:30") },
    });
  });

  it("asks for the missing time when only one is given", () => {
    expect(validateHours(hours({ endHour: "", endMinute: "" }))).toEqual({
      success: false,
      errors: { end: messages.end },
    });
    expect(validateHours(hours({ startMinute: "" }))).toEqual({
      success: false,
      errors: { start: messages.start },
    });
  });

  it("rejects times that are not on a clock", () => {
    expect(validateHours(hours({ startHour: "24", endMinute: "60" }))).toEqual({
      success: false,
      errors: { start: messages.start, end: messages.end },
    });
  });

  it("requires the end after the start, so hours cannot run past midnight", () => {
    for (const end of [
      { endHour: "09", endMinute: "00" },
      { endHour: "08", endMinute: "00" },
    ]) {
      expect(validateHours(hours(end))).toEqual({
        success: false,
        errors: { range: messages.range },
      });
    }
  });
});

describe("validateSitzungstag", () => {
  it("accepts a weekday with its own hours", () => {
    expect(validateSitzungstag(input(), [])).toEqual({
      success: true,
      entry: {
        weekday: 2,
        hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("12:30") },
      },
    });
  });

  it("accepts a weekday without hours of its own", () => {
    expect(validateSitzungstag({ ...emptySitzungstag, weekday: "5" }, [])).toEqual({
      success: true,
      entry: { weekday: 5, hours: null },
    });
  });

  it("asks for a weekday when none or one outside Monday to Friday is chosen", () => {
    for (const weekday of ["", "0", "6", "7", "x", "12"]) {
      expect(validateSitzungstag(input({ weekday }), [])).toEqual({
        success: false,
        errors: { weekday: messages.weekday },
      });
    }
  });

  it("reports every problem of the form at once", () => {
    expect(
      validateSitzungstag({ ...emptySitzungstag, startHour: "99", startMinute: "99" }, []),
    ).toEqual({
      success: false,
      errors: { weekday: messages.weekday, start: messages.start, end: messages.end },
    });
  });

  it("rejects a weekday that already is a Sitzungstag and names it", () => {
    const others = [{ weekday: 2 as const, hours: null }];
    expect(validateSitzungstag(input(), others)).toEqual({
      success: false,
      errors: { sameWeekday: messages.sameWeekday("Dienstag") },
    });
    expect(messages.sameWeekday("Dienstag")).toBe(
      "Dienstag ist schon ein Sitzungstag. Ändern Sie seine Verhandlungszeiten in der Tabelle.",
    );
  });

  it("accepts the same hours on another weekday", () => {
    const others = [
      {
        weekday: 3 as const,
        hours: { start: Temporal.PlainTime.from("09:00"), end: Temporal.PlainTime.from("12:30") },
      },
    ];
    expect(validateSitzungstag(input(), others).success).toBe(true);
  });
});

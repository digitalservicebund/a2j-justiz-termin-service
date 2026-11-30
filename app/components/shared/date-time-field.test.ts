import { describe, expect, it } from "vitest";

import { formatFieldName, readDateField, readTimeField } from "./date-time-field";

const time = { name: "start", hour: "startHour", minute: "startMinute" };
const date = { name: "date", day: "day", month: "month", year: "year" };

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
};

describe("formatFieldName", () => {
  it("names the marker after the field", () => {
    expect(formatFieldName("start")).toBe("start.format");
  });
});

describe("readTimeField", () => {
  it("reads the separate parts", () => {
    const source = form({ "start.format": "split", startHour: "9", startMinute: "30" });
    expect(readTimeField(source, time)).toEqual({ hour: "9", minute: "30" });
  });

  it("reads the native input when the marker says so, and ignores the parts", () => {
    const source = form({ "start.format": "native", start: "14:05", startHour: "9" });
    expect(readTimeField(source, time)).toEqual({ hour: "14", minute: "05" });
  });

  it("reads the parts without a marker, as from a query string", () => {
    const source = new URLSearchParams({ start: "14:05", startHour: "9", startMinute: "30" });
    expect(readTimeField(source, time)).toEqual({ hour: "9", minute: "30" });
  });

  it("reads the parts for a marker it does not know", () => {
    const source = form({ "start.format": "other", start: "14:05", startHour: "9" });
    expect(readTimeField(source, time)).toEqual({ hour: "9", minute: "" });
  });

  it("leaves missing values empty, and ignores file uploads", () => {
    expect(readTimeField(form({ "start.format": "native" }), time)).toEqual({
      hour: "",
      minute: "",
    });
    const source = new FormData();
    source.set("startHour", new File(["x"], "x.txt"));
    expect(readTimeField(source, time)).toEqual({ hour: "", minute: "" });
  });

  it("hands on a malformed native value so that validation rejects it", () => {
    const source = form({ "start.format": "native", start: "late" });
    expect(readTimeField(source, time)).toEqual({ hour: "late", minute: "" });
  });
});

describe("readDateField", () => {
  it("reads the separate parts", () => {
    const source = form({ day: "3", month: "12", year: "2026" });
    expect(readDateField(source, date)).toEqual({ day: "3", month: "12", year: "2026" });
  });

  it("reads the native input when the marker says so", () => {
    const source = form({ "date.format": "native", date: "2026-12-03", day: "1" });
    expect(readDateField(source, date)).toEqual({ day: "03", month: "12", year: "2026" });
  });

  it("hands on a malformed native value so that validation rejects it", () => {
    const source = form({ "date.format": "native", date: "3.12.2026" });
    expect(readDateField(source, date)).toEqual({ day: "3.12.2026", month: "", year: "" });
  });
});

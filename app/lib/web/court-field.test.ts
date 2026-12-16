import { describe, expect, it } from "vitest";

import { parseCourtField, readCourtSearch } from "./court-field.ts";
import { courtMessages } from "./court-form.ts";

describe("parseCourtField", () => {
  it("accepts a court of the dropdown", () => {
    expect(parseCourtField("B2402", { required: true })).toEqual({ code: "B2402" });
  });

  it("reads the empty option as no court when none is required", () => {
    expect(parseCourtField("", { required: false })).toEqual({ code: null });
    expect(parseCourtField(null, { required: false })).toEqual({ code: null });
  });

  it("asks for a court when one is required", () => {
    expect(parseCourtField("", { required: true })).toEqual({ problem: courtMessages.required });
    expect(parseCourtField(null, { required: true })).toEqual({ problem: courtMessages.required });
  });

  it.each([
    ["an unknown code", "Q0000"],
    ["a closed court", "R2710"],
    ["a Staatsanwaltschaft", "A1000S"],
  ])("rejects %s", (_, code) => {
    expect(parseCourtField(code, { required: false })).toEqual({ problem: courtMessages.invalid });
  });
});

const form = (fields: Record<string, string>) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return formData;
};

describe("readCourtSearch", () => {
  it("searches when the button asks for it, even without a query", () => {
    expect(
      readCourtSearch(form({ intent: "gericht-suchen", "gericht-suche": "B2402" })),
    ).toMatchObject({
      total: 1,
      courts: [{ code: "B2402" }],
    });
    expect(readCourtSearch(form({ intent: "gericht-suchen" }))).toEqual({
      query: "",
      problem: "Geben Sie einen Namen oder Code ein",
    });
  });

  it("searches on saving with a query not searched yet", () => {
    expect(readCourtSearch(form({ "gericht-suche": "B2402", courtCode: "" }))).toMatchObject({
      total: 1,
    });
    expect(
      readCourtSearch(
        form({ "gericht-suche": "B2402", "gericht-gesucht": "München", courtCode: "D2000" }),
      ),
    ).toMatchObject({ total: 1 });
  });

  it("saves without a query, or after the results of the same query came back", () => {
    expect(readCourtSearch(form({ courtCode: "" }))).toBeNull();
    expect(
      readCourtSearch(form({ "gericht-suche": "Amtsgericht", "gericht-gesucht": "Amtsgericht" })),
    ).toBeNull();
    expect(
      readCourtSearch(
        form({ "gericht-suche": "München ", "gericht-gesucht": " München", courtCode: "D2000" }),
      ),
    ).toBeNull();
  });
});

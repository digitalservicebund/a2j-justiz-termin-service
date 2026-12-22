import { describe, expect, it } from "vitest";

import { combineMessages } from "./combine-messages";

const date = "Geben Sie ein gültiges Datum an";
const start = "Geben Sie eine gültige Startzeit an";
const end = "Geben Sie eine gültige Endzeit an";

describe("combineMessages", () => {
  it("says nothing without a problem", () => {
    expect(combineMessages([])).toBeUndefined();
    expect(combineMessages([undefined, false, ""])).toBeUndefined();
  });

  it("keeps a single message as it is", () => {
    expect(combineMessages([date])).toBe(date);
  });

  // The four messages of the design.
  it.each([
    [[date], "Geben Sie ein gültiges Datum an"],
    [[date, start], "Geben Sie ein gültiges Datum und eine gültige Startzeit an"],
    [[date, end], "Geben Sie ein gültiges Datum und eine gültige Endzeit an"],
    [[date, start, end], "Geben Sie ein gültiges Datum, eine gültige Startzeit und Endzeit an"],
  ])("asks for everything at once: %j", (messages, expected) => {
    expect(combineMessages(messages)).toBe(expected);
  });

  it("leaves out the shared words of two times", () => {
    expect(combineMessages([start, end])).toBe("Geben Sie eine gültige Startzeit und Endzeit an");
  });

  it("joins two dates the same way", () => {
    expect(
      combineMessages([
        "Geben Sie ein gültiges Startdatum an",
        "Geben Sie ein gültiges Enddatum an",
      ]),
    ).toBe("Geben Sie ein gültiges Startdatum und Enddatum an");
  });

  it("keeps other problems as sentences of their own, in their order", () => {
    expect(combineMessages(["Das Datum darf nicht in der Vergangenheit liegen", start, end])).toBe(
      "Das Datum darf nicht in der Vergangenheit liegen. Geben Sie eine gültige Startzeit und Endzeit an",
    );
    expect(combineMessages([date, "Die Endzeit muss nach der Startzeit liegen"])).toBe(
      "Geben Sie ein gültiges Datum an. Die Endzeit muss nach der Startzeit liegen",
    );
  });

  it("names the same problem once", () => {
    const skipped = "Diese Uhrzeit gibt es wegen der Zeitumstellung nicht. Wählen Sie eine andere";
    expect(combineMessages([skipped, skipped])).toBe(skipped);
  });
});

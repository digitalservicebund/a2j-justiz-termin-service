import { describe, expect, it } from "vitest";

import { holidayAt, holidayStateOf } from "./holidays.server.ts";

// Court codes of GDS.Gerichte: the first letter is the Bundesland.
const BAYERN = "D2101";
const SACHSEN = "U1101";
const BERLIN = "F1101";
const BUND = "A1001";

describe("holidayStateOf", () => {
  it("takes the Bundesland from the first letter of the court code", () => {
    expect(holidayStateOf(BAYERN)).toBe("BY");
    expect(holidayStateOf(SACHSEN)).toBe("SN");
    expect(holidayStateOf("B2402")).toBe("BW");
  });

  it("has no Bundesland for a court of the Bund or without a court", () => {
    expect(holidayStateOf(BUND)).toBeUndefined();
    expect(holidayStateOf("C1001")).toBeUndefined();
    expect(holidayStateOf(null)).toBeUndefined();
    expect(holidayStateOf("")).toBeUndefined();
  });
});

describe("holidayAt", () => {
  it("names a nationwide holiday at every court", () => {
    for (const court of [BAYERN, SACHSEN, BERLIN, BUND, null]) {
      expect(holidayAt(court, "2027-01-01")).toBe("Neujahr");
      expect(holidayAt(court, "2027-10-03")).toBe("Tag der Deutschen Einheit");
    }
  });

  it("names a holiday of the Bundesland only at its courts", () => {
    expect(holidayAt(BAYERN, "2027-01-06")).toBe("Heilige Drei Könige");
    expect(holidayAt(SACHSEN, "2027-01-06")).toBeUndefined();
    expect(holidayAt(SACHSEN, "2027-11-17")).toBe("Buß- und Bettag");
    expect(holidayAt(BAYERN, "2027-11-17")).toBeUndefined();
    expect(holidayAt(BERLIN, "2027-03-08")).toBe("Internationaler Frauentag");
  });

  it("gives a court of the Bund and a draft without a court only the nationwide holidays", () => {
    expect(holidayAt(BUND, "2027-01-06")).toBeUndefined();
    expect(holidayAt(null, "2027-11-01")).toBeUndefined();
  });

  it("observes the Augsburger Hohes Friedensfest only at the courts in the city of Augsburg", () => {
    // 8 August 2027 is a Sunday, 8 August 2028 a Tuesday.
    for (const court of ["D2102", "D2100", "D6577"]) {
      expect(holidayAt(court, "2028-08-08")).toBe("Augsburger Friedensfest");
    }
    // Elsewhere in Bavaria, also at courts that carry "Augsburg" in their name but sit in another
    // town, and in every other Bundesland it is a working day.
    for (const court of [BAYERN, "D2110", "D9395", SACHSEN, BERLIN, BUND, null]) {
      expect(holidayAt(court, "2028-08-08")).toBeUndefined();
    }
  });

  it("keeps the holidays of Bavaria at the courts in Augsburg", () => {
    expect(holidayAt("D2102", "2027-01-06")).toBe("Heilige Drei Könige");
    expect(holidayAt("D2102", "2027-01-01")).toBe("Neujahr");
  });

  it("follows the moving holidays from year to year", () => {
    expect(holidayAt(BERLIN, "2026-04-03")).toBe("Karfreitag");
    expect(holidayAt(BERLIN, "2027-03-26")).toBe("Karfreitag");
  });

  it("counts Heiligabend and Silvester as working days, like the law does", () => {
    expect(holidayAt(BERLIN, "2026-12-24")).toBeUndefined();
    expect(holidayAt(BERLIN, "2026-12-31")).toBeUndefined();
  });

  it("is undefined on a working day", () => {
    expect(holidayAt(BAYERN, "2027-01-05")).toBeUndefined();
  });
});

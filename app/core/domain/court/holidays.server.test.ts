import { describe, expect, it } from "vitest";

import courtSeats from "./court-seats.json";
import { courtGroups } from "./court.ts";
import { holidayAt, holidayStateOf } from "./holidays.server.ts";
import localHolidays from "./local-holidays.json";

// Court codes of GDS.Gerichte: the first letter is the Bundesland.
const BAYERN = "D2101"; // Amtsgericht Aichach
const AUGSBURG = "D2102"; // Amtsgericht Augsburg
const NUERNBERG = "D3310"; // Amtsgericht Nürnberg
const MUENCHEN = "D2000"; // Oberlandesgericht München
const SACHSEN = "U1101"; // Amtsgericht Bautzen
const HOYERSWERDA = "U1109"; // Amtsgericht Hoyerswerda
const HEILIGENSTADT = "Y1109"; // Amtsgericht Heiligenstadt, Landkreis Eichsfeld
const MUEHLHAUSEN = "Y1110"; // Amtsgericht Mühlhausen, Unstrut-Hainich-Kreis
const ERFURT = "Y1106"; // Amtsgericht Erfurt
const BERLIN = "F1101";
const BUND = "A1001";

const certain = (name: string) => ({ name, certain: true });
const possible = (name: string) => ({ name, certain: false });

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
      expect(holidayAt(court, "2027-01-01")).toEqual(certain("Neujahr"));
      expect(holidayAt(court, "2027-10-03")).toEqual(certain("Tag der Deutschen Einheit"));
    }
  });

  it("names a holiday of the Bundesland only at its courts", () => {
    expect(holidayAt(BAYERN, "2027-01-06")).toEqual(certain("Heilige Drei Könige"));
    expect(holidayAt(SACHSEN, "2027-01-06")).toBeUndefined();
    expect(holidayAt(SACHSEN, "2027-11-17")).toEqual(certain("Buß- und Bettag"));
    expect(holidayAt(BAYERN, "2027-11-17")).toBeUndefined();
    expect(holidayAt(BERLIN, "2027-03-08")).toEqual(certain("Internationaler Frauentag"));
  });

  it("gives a court of the Bund and a draft without a court only the nationwide holidays", () => {
    expect(holidayAt(BUND, "2027-01-06")).toBeUndefined();
    expect(holidayAt(null, "2027-11-01")).toBeUndefined();
    expect(holidayAt(null, "2028-08-15")).toBeUndefined();
  });

  it("observes the Augsburger Hohes Friedensfest only at the courts in the city of Augsburg", () => {
    // 8 August 2028 is a Tuesday.
    for (const court of [AUGSBURG, "D2100", "D6577"]) {
      expect(holidayAt(court, "2028-08-08")).toEqual(certain("Augsburger Friedensfest"));
    }
    // Elsewhere in Bavaria, also at courts that carry "Augsburg" in their name but sit in another
    // town, and in every other Bundesland it is a working day.
    for (const court of [BAYERN, "D2110", "D9395", SACHSEN, BERLIN, BUND, null]) {
      expect(holidayAt(court, "2028-08-08")).toBeUndefined();
    }
  });

  it("keeps the holidays of Bavaria at the courts in Augsburg", () => {
    expect(holidayAt(AUGSBURG, "2027-01-06")).toEqual(certain("Heilige Drei Könige"));
  });

  it("observes Mariä Himmelfahrt at the Bavarian courts in municipalities on the official list", () => {
    // 15 August 2028 is a Tuesday. München and Augsburg are on the list, Nürnberg is not.
    expect(holidayAt(MUENCHEN, "2028-08-15")).toEqual(certain("Mariä Himmelfahrt"));
    expect(holidayAt(AUGSBURG, "2028-08-15")).toEqual(certain("Mariä Himmelfahrt"));
    expect(holidayAt(NUERNBERG, "2028-08-15")).toBeUndefined();
    expect(holidayAt(BERLIN, "2028-08-15")).toBeUndefined();
  });

  it("observes Fronleichnam in Sachsen only in the places of the regulation", () => {
    // 27 May 2027 is Fronleichnam. Salzenforst-Bolbritz, a part of Bautzen, observes it, but the
    // courts in Bautzen and Hoyerswerda do not sit in any of the places.
    expect(holidayAt(SACHSEN, "2027-05-27")).toBeUndefined();
    expect(holidayAt(HOYERSWERDA, "2027-05-27")).toBeUndefined();
  });

  it("observes Fronleichnam in Thüringen in the Landkreis Eichsfeld and the places of 1994", () => {
    // The whole Landkreis Eichsfeld, but only some places of the Unstrut-Hainich-Kreis and the
    // Wartburgkreis, where no court sits: Mühlhausen, Eisenach and Bad Salzungen are not among them.
    expect(holidayAt(HEILIGENSTADT, "2027-05-27")).toEqual(certain("Fronleichnam"));
    expect(holidayAt(MUEHLHAUSEN, "2027-05-27")).toBeUndefined();
    expect(holidayAt("Y1105", "2027-05-27")).toBeUndefined();
    expect(holidayAt("Y1301", "2027-05-27")).toBeUndefined();
    expect(holidayAt(ERFURT, "2027-05-27")).toBeUndefined();
  });

  it("only warns of a local holiday at a court the sources do not place", () => {
    // The outside chamber of the Landgericht Dresden, and a code the data does not know yet.
    expect(holidayAt("U1130", "2027-05-27")).toEqual(possible("Fronleichnam"));
    expect(holidayAt("D9999", "2028-08-15")).toEqual(possible("Mariä Himmelfahrt"));
    expect(holidayAt("D9999", "2028-08-08")).toEqual(possible("Augsburger Friedensfest"));
  });

  it("follows the moving holidays from year to year", () => {
    expect(holidayAt(BERLIN, "2026-04-03")).toEqual(certain("Karfreitag"));
    expect(holidayAt(BERLIN, "2027-03-26")).toEqual(certain("Karfreitag"));
  });

  it("counts Heiligabend and Silvester as working days, like the law does", () => {
    expect(holidayAt(BERLIN, "2026-12-24")).toBeUndefined();
    expect(holidayAt(BERLIN, "2026-12-31")).toBeUndefined();
  });

  it("is undefined on a working day", () => {
    expect(holidayAt(BAYERN, "2027-01-05")).toBeUndefined();
  });
});

describe("the data of the local holidays", () => {
  const LAENDER: Record<string, string> = { Bayern: "09", Sachsen: "14", Thüringen: "16" };
  const seats: Record<string, { municipality: string | null; town: string | null } | undefined> =
    courtSeats.seats;

  it("places every court a judge can pick in Bayern, Sachsen and Thüringen", () => {
    const missing = courtGroups
      .filter(({ label }) => label in LAENDER)
      .flatMap(({ courts }) => courts.map(({ code }) => code))
      .filter((code) => !seats[code]);
    // Run pnpm holidays:update after updating GDS.Gerichte.
    expect(missing).toEqual([]);
  });

  it("puts every court in a municipality of its own Land", () => {
    const elsewhere = courtGroups
      .filter(({ label }) => label in LAENDER)
      .flatMap(({ label, courts }) =>
        courts
          .map(({ code }) => [code, seats[code]?.municipality] as const)
          .filter(
            ([, municipality]) =>
              municipality !== null &&
              !new RegExp(`^${LAENDER[label]}\\d{6}$`).test(municipality ?? ""),
          ),
      );
    expect(elsewhere).toEqual([]);
  });

  it("leaves only courts no public source places without a municipality", () => {
    const unknown = Object.entries(seats).filter(([, seat]) => !seat?.municipality);
    expect(unknown.map(([code]) => code)).toEqual(["U1130"]);
  });

  it("names local holidays by valid keys of their Land", () => {
    const prefix: Record<string, string> = { BY: "09", SN: "14", TH: "16" };
    for (const { state, municipalities, districts } of localHolidays.holidays) {
      for (const key of municipalities as string[]) {
        expect(key).toMatch(new RegExp(`^${prefix[state]}\\d{6}$`));
      }
      for (const district of districts as string[]) {
        expect(district).toMatch(new RegExp(`^${prefix[state]}\\d{3}$`));
      }
    }
  });

  it("holds the official list of Bavaria, with Augsburg and without Nürnberg", () => {
    const [himmelfahrt] = localHolidays.holidays;
    expect(himmelfahrt?.name).toBe("Mariä Himmelfahrt");
    expect(himmelfahrt?.municipalities).toHaveLength(1708);
    expect(himmelfahrt?.municipalities).toContain("09761000");
    expect(himmelfahrt?.municipalities).not.toContain("09564000");
  });
});

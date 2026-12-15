import { describe, expect, it } from "vitest";

import courtSeats from "./court-seats.json";
import { courtGroups } from "./court.ts";
import {
  holidayAt,
  holidayStateOf,
  holidaysOf,
  isNationwideHoliday,
  type State,
} from "./holidays.server.ts";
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
const daysOf = (state: State | undefined, year: number) =>
  [...holidaysOf(state, year).keys()].sort();

const day = (value: string) => Temporal.PlainDate.from(value);

describe("holidayStateOf", () => {
  it("takes the Bundesland from the first letter of the court code", () => {
    expect(holidayStateOf(BAYERN)).toBe("BY");
    expect(holidayStateOf(SACHSEN)).toBe("SN");
    expect(holidayStateOf("B2402")).toBe("BW");
  });

  it("places Testgericht in Berlin", () => {
    expect(holidayStateOf("F-TEST")).toBe("BE");
  });

  it("has no Bundesland for a court of the Bund or without a court", () => {
    expect(holidayStateOf(BUND)).toBeUndefined();
    expect(holidayStateOf("C1001")).toBeUndefined();
    expect(holidayStateOf(null)).toBeUndefined();
    expect(holidayStateOf("")).toBeUndefined();
  });
});

describe("holidaysOf", () => {
  // Easter Sunday 2027 is 28 March.
  const NATIONWIDE_2027 = [
    "2027-01-01", // Neujahr
    "2027-03-26", // Karfreitag
    "2027-03-29", // Ostermontag
    "2027-05-01", // Maifeiertag
    "2027-05-06", // Christi Himmelfahrt
    "2027-05-17", // Pfingstmontag
    "2027-10-03", // Tag der Deutschen Einheit
    "2027-12-25", // 1. Weihnachtstag
    "2027-12-26", // 2. Weihnachtstag
  ];
  const HEILIGE_DREI_KOENIGE = "2027-01-06";
  const FRAUENTAG = "2027-03-08";
  const OSTERSONNTAG = "2027-03-28";
  const PFINGSTSONNTAG = "2027-05-16";
  const FRONLEICHNAM = "2027-05-27";
  const MARIAE_HIMMELFAHRT = "2027-08-15";
  const WELTKINDERTAG = "2027-09-20";
  const REFORMATIONSTAG = "2027-10-31";
  const ALLERHEILIGEN = "2027-11-01";
  const BUSS_UND_BETTAG = "2027-11-17";

  // The days each Feiertagsgesetz adds to the nationwide ones. Holidays that only hold in some
  // places are not among them.
  const BY_STATE: Record<State, string[]> = {
    BB: [OSTERSONNTAG, PFINGSTSONNTAG, REFORMATIONSTAG],
    BE: [FRAUENTAG],
    BW: [HEILIGE_DREI_KOENIGE, FRONLEICHNAM, ALLERHEILIGEN],
    BY: [HEILIGE_DREI_KOENIGE, FRONLEICHNAM, ALLERHEILIGEN],
    HB: [REFORMATIONSTAG],
    HE: [FRONLEICHNAM],
    HH: [REFORMATIONSTAG],
    MV: [FRAUENTAG, REFORMATIONSTAG],
    NI: [REFORMATIONSTAG],
    NW: [FRONLEICHNAM, ALLERHEILIGEN],
    RP: [FRONLEICHNAM, ALLERHEILIGEN],
    SH: [REFORMATIONSTAG],
    SL: [FRONLEICHNAM, MARIAE_HIMMELFAHRT, ALLERHEILIGEN],
    SN: [REFORMATIONSTAG, BUSS_UND_BETTAG],
    ST: [HEILIGE_DREI_KOENIGE, REFORMATIONSTAG],
    TH: [WELTKINDERTAG, REFORMATIONSTAG],
  };

  it("has the nationwide holidays without a Bundesland", () => {
    expect(daysOf(undefined, 2027)).toEqual(NATIONWIDE_2027);
  });

  it.each(Object.entries(BY_STATE))("has the holidays of %s", (state, days) => {
    expect(daysOf(state as State, 2027)).toEqual([...NATIONWIDE_2027, ...days].sort());
  });

  it("names every holiday", () => {
    expect(Object.fromEntries(holidaysOf("BB", 2027))).toEqual({
      "2027-01-01": "Neujahr",
      "2027-03-26": "Karfreitag",
      "2027-03-28": "Ostersonntag",
      "2027-03-29": "Ostermontag",
      "2027-05-01": "Maifeiertag",
      "2027-05-06": "Christi Himmelfahrt",
      "2027-05-16": "Pfingstsonntag",
      "2027-05-17": "Pfingstmontag",
      "2027-10-03": "Tag der Deutschen Einheit",
      "2027-10-31": "Reformationstag",
      "2027-12-25": "1. Weihnachtstag",
      "2027-12-26": "2. Weihnachtstag",
    });
  });

  it("moves the holidays that count from Easter with it", () => {
    // Easter Sunday 2038 is 25 April, the latest date it can fall on.
    const days = holidaysOf("BW", 2038);
    expect(days.get("2038-04-23")).toBe("Karfreitag");
    expect(days.get("2038-04-26")).toBe("Ostermontag");
    expect(days.get("2038-06-03")).toBe("Christi Himmelfahrt");
    expect(days.get("2038-06-14")).toBe("Pfingstmontag");
    expect(days.get("2038-06-24")).toBe("Fronleichnam");
  });

  it("puts Buß- und Bettag on the Wednesday before 23 November", () => {
    expect(holidaysOf("SN", 2026).get("2026-11-18")).toBe("Buß- und Bettag");
    // In 2028 22 November itself is a Wednesday, in 2033 a Tuesday.
    expect(holidaysOf("SN", 2028).get("2028-11-22")).toBe("Buß- und Bettag");
    expect(holidaysOf("SN", 2033).get("2033-11-16")).toBe("Buß- und Bettag");
  });

  it("starts a new holiday in the year the law first applied it", () => {
    expect(holidaysOf("NI", 2018).get("2018-10-31")).toBe("Reformationstag");
    expect(holidaysOf("BE", 2018).get("2018-03-08")).toBeUndefined();
    expect(holidaysOf("BE", 2019).get("2019-03-08")).toBe("Internationaler Frauentag");
    expect(holidaysOf("MV", 2022).get("2022-03-08")).toBeUndefined();
    expect(holidaysOf("MV", 2023).get("2023-03-08")).toBe("Internationaler Frauentag");
    expect(holidaysOf("TH", 2018).get("2018-09-20")).toBeUndefined();
    expect(holidaysOf("TH", 2019).get("2019-09-20")).toBe("Weltkindertag");
  });

  it("holds a one-off holiday only in its year", () => {
    expect(holidaysOf(undefined, 2017).get("2017-10-31")).toBe("Reformationstag");
    expect(holidaysOf("BY", 2017).get("2017-10-31")).toBe("Reformationstag");
    expect(holidaysOf("BY", 2027).get("2027-10-31")).toBeUndefined();
    expect(holidaysOf("BE", 2025).get("2025-05-08")).toBe("Tag der Befreiung (80. Jahrestag)");
    expect(holidaysOf("BE", 2026).get("2026-05-08")).toBeUndefined();
    expect(holidaysOf("BE", 2028).get("2028-06-17")).toBe(
      "75. Jahrestag des Aufstandes vom 17. Juni 1953",
    );
    expect(holidaysOf("BE", 2029).get("2029-06-17")).toBeUndefined();
    expect(holidaysOf("BB", 2028).get("2028-06-17")).toBeUndefined();
  });
});

describe("holidayAt", () => {
  it("names a nationwide holiday at every court", () => {
    for (const court of [BAYERN, SACHSEN, BERLIN, BUND, null]) {
      expect(holidayAt(court, day("2027-01-01"))).toEqual(certain("Neujahr"));
      expect(holidayAt(court, day("2027-10-03"))).toEqual(certain("Tag der Deutschen Einheit"));
    }
  });

  it("names a holiday of the Bundesland only at its courts", () => {
    expect(holidayAt(BAYERN, day("2027-01-06"))).toEqual(certain("Heilige Drei Könige"));
    expect(holidayAt(SACHSEN, day("2027-01-06"))).toBeUndefined();
    expect(holidayAt(SACHSEN, day("2027-11-17"))).toEqual(certain("Buß- und Bettag"));
    expect(holidayAt(BAYERN, day("2027-11-17"))).toBeUndefined();
    expect(holidayAt(BERLIN, day("2027-03-08"))).toEqual(certain("Internationaler Frauentag"));
  });

  it("gives a court of the Bund and a draft without a court only the nationwide holidays", () => {
    expect(holidayAt(BUND, day("2027-01-06"))).toBeUndefined();
    expect(holidayAt(null, day("2027-11-01"))).toBeUndefined();
    expect(holidayAt(null, day("2028-08-15"))).toBeUndefined();
  });

  it("observes the Augsburger Hohes Friedensfest only at the courts in the city of Augsburg", () => {
    // 8 August 2028 is a Tuesday.
    for (const court of [AUGSBURG, "D2100", "D6577"]) {
      expect(holidayAt(court, day("2028-08-08"))).toEqual(certain("Augsburger Friedensfest"));
    }
    // Elsewhere in Bavaria, also at courts that carry "Augsburg" in their name but sit in another
    // town, and in every other Bundesland it is a working day.
    for (const court of [BAYERN, "D2110", "D9395", SACHSEN, BERLIN, BUND, null]) {
      expect(holidayAt(court, day("2028-08-08"))).toBeUndefined();
    }
  });

  it("keeps the holidays of Bavaria at the courts in Augsburg", () => {
    expect(holidayAt(AUGSBURG, day("2027-01-06"))).toEqual(certain("Heilige Drei Könige"));
  });

  it("observes Mariä Himmelfahrt at the Bavarian courts in municipalities on the official list", () => {
    // 15 August 2028 is a Tuesday. München and Augsburg are on the list, Nürnberg is not.
    expect(holidayAt(MUENCHEN, day("2028-08-15"))).toEqual(certain("Mariä Himmelfahrt"));
    expect(holidayAt(AUGSBURG, day("2028-08-15"))).toEqual(certain("Mariä Himmelfahrt"));
    expect(holidayAt(NUERNBERG, day("2028-08-15"))).toBeUndefined();
    expect(holidayAt(BERLIN, day("2028-08-15"))).toBeUndefined();
  });

  it("observes Fronleichnam in Sachsen only in the places of the regulation", () => {
    // 27 May 2027 is Fronleichnam. Salzenforst-Bolbritz, a part of Bautzen, observes it, but the
    // courts in Bautzen and Hoyerswerda do not sit in any of the places.
    expect(holidayAt(SACHSEN, day("2027-05-27"))).toBeUndefined();
    expect(holidayAt(HOYERSWERDA, day("2027-05-27"))).toBeUndefined();
  });

  it("observes Fronleichnam in Thüringen in the Landkreis Eichsfeld and the places of 1994", () => {
    // The whole Landkreis Eichsfeld, but only some places of the Unstrut-Hainich-Kreis and the
    // Wartburgkreis, where no court sits: Mühlhausen, Eisenach and Bad Salzungen are not among them.
    expect(holidayAt(HEILIGENSTADT, day("2027-05-27"))).toEqual(certain("Fronleichnam"));
    expect(holidayAt(MUEHLHAUSEN, day("2027-05-27"))).toBeUndefined();
    expect(holidayAt("Y1105", day("2027-05-27"))).toBeUndefined();
    expect(holidayAt("Y1301", day("2027-05-27"))).toBeUndefined();
    expect(holidayAt(ERFURT, day("2027-05-27"))).toBeUndefined();
  });

  it("moves a local Fronleichnam with Easter", () => {
    // Easter Sunday 2026 is 5 April, so Fronleichnam is 4 June.
    expect(holidayAt(HEILIGENSTADT, day("2026-06-04"))).toEqual(certain("Fronleichnam"));
    expect(holidayAt(HEILIGENSTADT, day("2026-05-27"))).toBeUndefined();
  });

  it("only warns of a local holiday at a court the sources do not place", () => {
    // The outside chamber of the Landgericht Dresden, and a code the data does not know yet.
    expect(holidayAt("U1130", day("2027-05-27"))).toEqual(possible("Fronleichnam"));
    expect(holidayAt("D9999", day("2028-08-15"))).toEqual(possible("Mariä Himmelfahrt"));
    expect(holidayAt("D9999", day("2028-08-08"))).toEqual(possible("Augsburger Friedensfest"));
  });

  it("follows the moving holidays from year to year", () => {
    expect(holidayAt(BERLIN, day("2026-04-03"))).toEqual(certain("Karfreitag"));
    expect(holidayAt(BERLIN, day("2027-03-26"))).toEqual(certain("Karfreitag"));
  });

  it("counts Heiligabend and Silvester as working days, like the law does", () => {
    expect(holidayAt(BERLIN, day("2026-12-24"))).toBeUndefined();
    expect(holidayAt(BERLIN, day("2026-12-31"))).toBeUndefined();
  });

  it("is undefined on a working day", () => {
    expect(holidayAt(BAYERN, day("2027-01-05"))).toBeUndefined();
  });
});

describe("isNationwideHoliday", () => {
  it("names the holidays of every Bundesland only", () => {
    expect(isNationwideHoliday(day("2026-12-25"))).toBe(true);
    expect(isNationwideHoliday(day("2026-01-06"))).toBe(false);
    expect(isNationwideHoliday(day("2026-12-28"))).toBe(false);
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
    // After updating GDS.Gerichte, add a new court to court-seats.json by hand.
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

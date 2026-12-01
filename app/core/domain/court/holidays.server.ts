import Holidays from "date-holidays";

// The public holidays at a court, from the data of date-holidays. Server only: the data of every
// country is large and stays out of the browser.

// The first letter of a court code says which Bundesland the court belongs to (see court.ts). A
// court of the Bund or the EU, and a draft without a court, only get the nationwide holidays.
const STATES: Record<string, string> = {
  B: "BW",
  D: "BY",
  F: "BE",
  G: "BB",
  H: "HB",
  K: "HH",
  M: "HE",
  N: "MV",
  P: "NI",
  R: "NW",
  T: "RP",
  U: "SN",
  V: "SL",
  W: "ST",
  X: "SH",
  Y: "TH",
};

const NATIONWIDE = "DE";

// The ISO code of the Bundesland of the court, as date-holidays names it, or undefined for a court
// that belongs to no Bundesland.
export const holidayStateOf = (courtCode: string | null | undefined): string | undefined =>
  courtCode ? STATES[courtCode.charAt(0)] : undefined;

// The courts that sit in the city of Augsburg, which alone observes the Augsburger Hohes
// Friedensfest (and, like the Catholic communities of Bavaria, Mariä Himmelfahrt). Listed by code,
// because some entries of GDS.Gerichte carry "Augsburg" in their name but sit elsewhere, such as
// the Zweigstelle Schwabmünchen or the Kammer Neu-Ulm of the Arbeitsgericht.
const AUGSBURG = new Set([
  "D2100", // Landgericht Augsburg
  "D2102", // Amtsgericht Augsburg
  "D2102V", // Registergericht Amtsgericht Augsburg
  "D6249", // Sozialgericht Augsburg
  "D6250", // Arbeitsgericht Augsburg
  "D6577", // Verwaltungsgericht Augsburg
  "D8902", // Finanzgericht Augsburg
]);

// Otherwise only the holidays of a whole Bundesland count. Those of other communities, such as
// Mariä Himmelfahrt in the Catholic communities of Bavaria, are left out: the court code does not
// say where in the Bundesland the court is.
const regionOf = (courtCode: string | null | undefined) =>
  courtCode && AUGSBURG.has(courtCode) ? "A" : undefined;

const calendars = new Map<string, Map<string, string>>();

// The public holidays of one year in one Bundesland and region, by Berlin day "YYYY-MM-DD".
function holidaysOf(
  state: string | undefined,
  region: string | undefined,
  year: number,
): Map<string, string> {
  const key = `${state ?? NATIONWIDE}-${region ?? ""}-${year}`;
  const cached = calendars.get(key);
  if (cached) return cached;
  const calendar = new Holidays(
    { country: "DE", ...(state ? { state } : {}), ...(state && region ? { region } : {}) },
    { languages: ["de"], types: ["public"] },
  );
  const days = new Map(
    calendar
      .getHolidays(year)
      .filter(({ type }) => type === "public")
      // "2027-01-06 00:00:00", a day in the time zone of the country.
      .map(({ date, name }) => [date.slice(0, 10), name] as const),
  );
  calendars.set(key, days);
  return days;
}

// The name of the public holiday on a Berlin day "YYYY-MM-DD" at the court, or undefined on a
// working day.
export function holidayAt(courtCode: string | null | undefined, day: string): string | undefined {
  return holidaysOf(holidayStateOf(courtCode), regionOf(courtCode), Number(day.slice(0, 4))).get(
    day,
  );
}

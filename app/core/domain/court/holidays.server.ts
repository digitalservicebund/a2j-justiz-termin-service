import Holidays from "date-holidays";

import courtSeats from "./court-seats.json";
import localHolidays from "./local-holidays.json";

// The public holidays at a court, from the data of date-holidays. Server only: the data of every
// country is large and stays out of the browser.
//
// The Bundesland decides most of them. Some only hold in some municipalities of Bayern, Sachsen and
// Thüringen; court-seats.json says where each court sits and local-holidays.json where those days
// hold. Both files come from public government sources, see scripts/update-local-holidays.ts.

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

// A holiday on a day at a court. It is uncertain when it only holds in some places and the sources
// do not say whether the court sits in one of them.
export type Holiday = { name: string; certain: boolean };

type Seat = { municipality: string | null; town: string | null };
const seats: Record<string, Seat | undefined> = courtSeats.seats;

type LocalHoliday = {
  name: string;
  state: string;
  // The region of date-holidays that knows the date.
  region: string;
  // Amtliche Gemeindeschlüssel, the first five digits of them for a whole Kreis, and the names of
  // places that are part of a municipality now.
  municipalities: string[];
  districts: string[];
  parts: string[];
};
const local: LocalHoliday[] = localHolidays.holidays;

// Whether a local holiday holds at the court: for certain, possibly, or not at all.
function localHolidayAt(holiday: LocalHoliday, courtCode: string): boolean | undefined {
  const seat = seats[courtCode];
  // A court the sources do not place may sit anywhere in the Land.
  if (!seat?.municipality) return false;
  if (holiday.municipalities.includes(seat.municipality)) return true;
  const municipality = seat.municipality;
  if (holiday.districts.some((district) => municipality.startsWith(district))) return true;
  if (seat.town && holiday.parts.includes(seat.town)) return true;
  return undefined;
}

const calendars = new Map<string, Map<string, string>>();

// The public holidays of one year in one Bundesland or one of its regions, by Berlin day
// "YYYY-MM-DD".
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

// The public holiday on a Berlin day "YYYY-MM-DD" at the court, or undefined on a working day.
export function holidayAt(courtCode: string | null | undefined, day: string): Holiday | undefined {
  const state = holidayStateOf(courtCode);
  const year = Number(day.slice(0, 4));
  const name = holidaysOf(state, undefined, year).get(day);
  if (name) return { name, certain: true };
  if (!courtCode || !state) return undefined;

  // date-holidays knows the date of a local holiday from a region of the Land; only the named day
  // is taken from it, since a region of the library may hold more than one.
  for (const holiday of local) {
    if (holiday.state !== state) continue;
    if (holidaysOf(state, holiday.region, year).get(day) !== holiday.name) continue;
    const holds = localHolidayAt(holiday, courtCode);
    if (holds !== undefined) return { name: holiday.name, certain: holds };
  }
  return undefined;
}

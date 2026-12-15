import { easterSunday } from "../time/easter.server.ts";
import courtSeats from "./court-seats.json" with { type: "json" };
import localHolidays from "./local-holidays.json" with { type: "json" };

// The public holidays at a court. It holds the rules of every Land, so it only runs on the server.
//
// The Bundesland decides most of them, by its Feiertagsgesetz. Some only hold in some municipalities
// of Bayern, Sachsen and Thüringen; court-seats.json says where each court sits and
// local-holidays.json where those days hold. Both files name their public government sources and
// hold until 2031, see "Public holidays" in the README.
//
// The rules are those in force since 2017, with the days that came later from the year they first
// held. Earlier years are not needed: a Terminanfrage asks for days in the future. Where they come
// from and how they were checked: "Public holidays" in the README.

// The ISO 3166-2 code of a Bundesland, without the "DE-".
export type State =
  | "BB"
  | "BE"
  | "BW"
  | "BY"
  | "HB"
  | "HE"
  | "HH"
  | "MV"
  | "NI"
  | "NW"
  | "RP"
  | "SH"
  | "SL"
  | "SN"
  | "ST"
  | "TH";

// The first letter of a court code says which Bundesland the court belongs to (see court.ts). A
// court of the Bund or the EU, and a draft without a court, only get the nationwide holidays.
const STATES: Record<string, State> = {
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

// The Bundesland of the court, or undefined for a court that belongs to no Bundesland.
export const holidayStateOf = (courtCode: string | null | undefined): State | undefined =>
  courtCode ? STATES[courtCode.charAt(0)] : undefined;

// A holiday on a day at a court. It is uncertain when it only holds in some places and the sources
// do not say whether the court sits in one of them.
export type Holiday = { name: string; certain: boolean };

// The date of a holiday in a year, or undefined when it does not hold that year.
type DateOf = (year: number) => Temporal.PlainDate | undefined;

const fixed =
  (month: number, day: number): DateOf =>
  (year) =>
    Temporal.PlainDate.from({ year, month, day });

const afterEaster =
  (days: number): DateOf =>
  (year) =>
    easterSunday(year).add({ days });

// The Wednesday before 23 November.
const bussUndBettag: DateOf = (year) => {
  const day = Temporal.PlainDate.from({ year, month: 11, day: 22 });
  return day.subtract({ days: (day.dayOfWeek - 3 + 7) % 7 });
};

// A holiday that a law introduced, from the first year it held.
const since =
  (first: number, dateOf: DateOf): DateOf =>
  (year) =>
    year >= first ? dateOf(year) : undefined;

// A holiday that holds once.
const once = (day: string): DateOf => {
  const date = Temporal.PlainDate.from(day);
  return (year) => (year === date.year ? date : undefined);
};

type Rule = { name: string; dateOf: DateOf };

const FRONLEICHNAM = afterEaster(60);
const MARIAE_HIMMELFAHRT = fixed(8, 15);

const NATIONWIDE: Rule[] = [
  { name: "Neujahr", dateOf: fixed(1, 1) },
  { name: "Karfreitag", dateOf: afterEaster(-2) },
  { name: "Ostermontag", dateOf: afterEaster(1) },
  { name: "Maifeiertag", dateOf: fixed(5, 1) },
  { name: "Christi Himmelfahrt", dateOf: afterEaster(39) },
  { name: "Pfingstmontag", dateOf: afterEaster(50) },
  { name: "Tag der Deutschen Einheit", dateOf: fixed(10, 3) },
  { name: "1. Weihnachtstag", dateOf: fixed(12, 25) },
  { name: "2. Weihnachtstag", dateOf: fixed(12, 26) },
  // The 500th anniversary of the Reformation, in every Land.
  { name: "Reformationstag", dateOf: once("2017-10-31") },
];

const heiligeDreiKoenige: Rule = { name: "Heilige Drei Könige", dateOf: fixed(1, 6) };
const fronleichnam: Rule = { name: "Fronleichnam", dateOf: FRONLEICHNAM };
const allerheiligen: Rule = { name: "Allerheiligen", dateOf: fixed(11, 1) };
const reformationstag: Rule = { name: "Reformationstag", dateOf: fixed(10, 31) };
// Bremen, Hamburg, Niedersachsen and Schleswig-Holstein made it a holiday from 2018.
const reformationstagSince2018: Rule = {
  name: "Reformationstag",
  dateOf: since(2018, fixed(10, 31)),
};

const BY_STATE: Record<State, Rule[]> = {
  BB: [
    { name: "Ostersonntag", dateOf: afterEaster(0) },
    { name: "Pfingstsonntag", dateOf: afterEaster(49) },
    reformationstag,
  ],
  BE: [
    { name: "Internationaler Frauentag", dateOf: since(2019, fixed(3, 8)) },
    { name: "Tag der Befreiung (75. Jahrestag)", dateOf: once("2020-05-08") },
    { name: "Tag der Befreiung (80. Jahrestag)", dateOf: once("2025-05-08") },
    // Sonn- und Feiertagsgesetz Berlin, as amended in GVBl. 2024, S. 460.
    { name: "75. Jahrestag des Aufstandes vom 17. Juni 1953", dateOf: once("2028-06-17") },
  ],
  BW: [heiligeDreiKoenige, fronleichnam, allerheiligen],
  // Mariä Himmelfahrt and the Augsburger Friedensfest only hold in some places, see
  // local-holidays.json.
  BY: [heiligeDreiKoenige, fronleichnam, allerheiligen],
  HB: [reformationstagSince2018],
  HE: [fronleichnam],
  HH: [reformationstagSince2018],
  MV: [{ name: "Internationaler Frauentag", dateOf: since(2023, fixed(3, 8)) }, reformationstag],
  NI: [reformationstagSince2018],
  NW: [fronleichnam, allerheiligen],
  RP: [fronleichnam, allerheiligen],
  SH: [reformationstagSince2018],
  SL: [fronleichnam, { name: "Mariä Himmelfahrt", dateOf: MARIAE_HIMMELFAHRT }, allerheiligen],
  // Fronleichnam only holds in some places, see local-holidays.json.
  SN: [reformationstag, { name: "Buß- und Bettag", dateOf: bussUndBettag }],
  ST: [heiligeDreiKoenige, reformationstag],
  // Fronleichnam only holds in some places, see local-holidays.json.
  TH: [{ name: "Weltkindertag", dateOf: since(2019, fixed(9, 20)) }, reformationstag],
};

// The date of each holiday in local-holidays.json, by its name.
const LOCAL_DATES: Record<string, DateOf | undefined> = {
  "Mariä Himmelfahrt": MARIAE_HIMMELFAHRT,
  "Augsburger Friedensfest": fixed(8, 8),
  Fronleichnam: FRONLEICHNAM,
};

type Seat = { municipality: string | null; town: string | null };
const seats: Record<string, Seat | undefined> = courtSeats.seats;

type LocalHoliday = {
  name: string;
  state: string;
  dateOf: DateOf;
  // Amtliche Gemeindeschlüssel, the first five digits of them for a whole Kreis, and the names of
  // places that are part of a municipality now.
  municipalities: string[];
  districts: string[];
  parts: string[];
};
const local: LocalHoliday[] = localHolidays.holidays.map((holiday) => {
  const dateOf = LOCAL_DATES[holiday.name];
  // local-holidays.json is generated; a new holiday there needs its date here.
  if (!dateOf) throw new Error(`No date for a local holiday: ${holiday.name}`);
  return { ...holiday, dateOf };
});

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

// The public holidays of one year in a Bundesland, or the nationwide ones without a Bundesland, by
// day "YYYY-MM-DD". Local holidays are not among them.
export function holidaysOf(state: State | undefined, year: number): Map<string, string> {
  const key = `${state ?? "DE"}-${year}`;
  const cached = calendars.get(key);
  if (cached) return cached;
  const days = new Map<string, string>();
  for (const { name, dateOf } of [...NATIONWIDE, ...(state ? BY_STATE[state] : [])]) {
    const date = dateOf(year);
    if (date) days.set(date.toString(), name);
  }
  calendars.set(key, days);
  return days;
}

// The public holiday on a Berlin day at the court, or undefined on a working day.
export function holidayAt(
  courtCode: string | null | undefined,
  date: Temporal.PlainDate,
): Holiday | undefined {
  const state = holidayStateOf(courtCode);
  const { year } = date;
  const day = date.toString();
  const name = holidaysOf(state, year).get(day);
  if (name) return { name, certain: true };
  if (!courtCode || !state) return undefined;

  for (const holiday of local) {
    if (holiday.state !== state) continue;
    if (!holiday.dateOf(year)?.equals(date)) continue;
    const holds = localHolidayAt(holiday, courtCode);
    if (holds !== undefined) return { name: holiday.name, certain: holds };
  }
  return undefined;
}

// Whether a Berlin day is a public holiday in every Bundesland.
export const isNationwideHoliday = (day: Temporal.PlainDate): boolean =>
  holidaysOf(undefined, day.year).has(day.toString());

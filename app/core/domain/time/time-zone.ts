// Every appointment happens in Germany, so all dates and times are read and shown in Berlin time,
// whatever the time zone of the server or the browser is.
export const TIME_ZONE = "Europe/Berlin";

// sv-SE writes a date as YYYY-MM-DD, which sorts and compares correctly as a string.
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE });

// The Berlin calendar day an instant falls on, as "YYYY-MM-DD". Shortly after midnight in Berlin
// the UTC day is still the day before, so this is the only way to ask "which day is this?".
export const berlinDay = (instant: Date): string => dayFormat.format(instant);

const wallClockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

// A Berlin wall-clock time as [year, month (0 to 11), day, hour, minute, second, millisecond], the
// way calendar widgets such as FullCalendar count. They ask for these two functions to show
// instants in a named time zone.
export type WallClockArray = readonly number[];

// The Berlin wall-clock time of an instant, in milliseconds since the epoch.
export function berlinWallClockArray(instant: number): number[] {
  const part = Object.fromEntries(
    wallClockFormat.formatToParts(instant).map(({ type, value }) => [type, Number(value)]),
  );
  const millisecond = ((instant % 1000) + 1000) % 1000;
  return [
    part.year!,
    part.month! - 1,
    part.day!,
    part.hour!,
    part.minute!,
    part.second!,
    millisecond,
  ];
}

const MINUTE = 60 * 1000;

const asUtc = ([
  year = 1970,
  month = 0,
  day = 1,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
]: WallClockArray) => Date.UTC(year, month, day, hour, minute, second, ms);

// How many minutes Berlin is ahead of UTC at an instant: 60 in winter, 120 in summer.
const offsetAt = (instant: number) => (asUtc(berlinWallClockArray(instant)) - instant) / MINUTE;

// How many minutes Berlin is ahead of UTC at a wall-clock time. The wall-clock time read as UTC lies
// one or two hours after the instant it names, so the offset there is a first guess, and the offset
// at the guessed instant is the answer. A time the switch to summer time skips gets the winter
// offset, a time the switch back repeats the later, winter one.
export function berlinOffsetMinutes(wallClock: WallClockArray): number {
  const guess = asUtc(wallClock);
  return offsetAt(guess - offsetAt(guess) * MINUTE);
}

// The conversion between Temporal values and the strings that loaders and actions return. React
// Router cannot send Temporal values to the browser, so loaders turn them into strings with these
// and components turn them back before they format them. Each passes null through.

// A calendar day, as "YYYY-MM-DD".
export function dayToWire(day: Temporal.PlainDate): string;
export function dayToWire(day: Temporal.PlainDate | null): string | null;
export function dayToWire(day: Temporal.PlainDate | null): string | null {
  return day === null ? null : day.toString();
}

export function dayFromWire(value: string): Temporal.PlainDate;
export function dayFromWire(value: string | null): Temporal.PlainDate | null;
export function dayFromWire(value: string | null): Temporal.PlainDate | null {
  return value === null ? null : Temporal.PlainDate.from(value);
}

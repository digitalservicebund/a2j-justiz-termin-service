// How far ahead the draft page proposes the Rückmeldedatum: the how-manyth working day
// (Arbeitstag) from today on, which each judge chooses in the settings. Today counts if it is a
// working day, so 1 proposes today and 0 means nothing.

// For judges who have not chosen. The column richter.response_working_days has the same default
// (migration 0023).
export const DEFAULT_RESPONSE_WORKING_DAYS = 3;
export const MIN_RESPONSE_WORKING_DAYS = 1;
export const MAX_RESPONSE_WORKING_DAYS = 60;

export const responseWorkingDaysMessage = `Bitte geben Sie eine Zahl zwischen ${MIN_RESPONSE_WORKING_DAYS} und ${MAX_RESPONSE_WORKING_DAYS} ein.`;

// The number stored in a richter row, or the default without one.
export const responseWorkingDays = (row: { response_working_days: number } | undefined): number =>
  row ? row.response_working_days : DEFAULT_RESPONSE_WORKING_DAYS;

// Reads the number as typed into the settings: a whole number from 1 to 60.
export function parseResponseWorkingDays(
  value: string,
): { days: number; problem?: undefined } | { problem: string } {
  const trimmed = value.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return { problem: responseWorkingDaysMessage };
  const days = Number(trimmed);
  if (days < MIN_RESPONSE_WORKING_DAYS || days > MAX_RESPONSE_WORKING_DAYS) {
    return { problem: responseWorkingDaysMessage };
  }
  return { days };
}

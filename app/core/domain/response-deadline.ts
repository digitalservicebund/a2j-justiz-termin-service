// How far ahead the draft page proposes the Rückmeldedatum: a number of working days after today,
// which each judge chooses in the settings.

// For judges who have not chosen. The column richter.response_working_days has the same default
// (migration 0022).
export const DEFAULT_RESPONSE_WORKING_DAYS = 5;
export const MIN_RESPONSE_WORKING_DAYS = 0;
export const MAX_RESPONSE_WORKING_DAYS = 60;

export const responseWorkingDaysMessage = `Bitte geben Sie eine Zahl zwischen ${MIN_RESPONSE_WORKING_DAYS} und ${MAX_RESPONSE_WORKING_DAYS} ein.`;

// The number stored in a richter row, or the default without one.
export const responseWorkingDays = (row: { response_working_days: number } | undefined): number =>
  row ? row.response_working_days : DEFAULT_RESPONSE_WORKING_DAYS;

// Reads the number as typed into the settings: a whole number from 0 to 60.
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

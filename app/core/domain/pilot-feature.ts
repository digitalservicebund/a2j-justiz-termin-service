// Pilot features are new behaviour that each user can switch on for themselves in the settings,
// while the old behaviour stays the default. A feature is off unless the user switched it on.
//
// To end a pilot, remove its key here. Rows that still hold it are ignored.

export const PILOT_FEATURES = [
  // Native date and time inputs instead of separate fields for day, month, year, hour and minute.
  "native-date-time",
] as const;

export type PilotFeature = (typeof PILOT_FEATURES)[number];

export const isPilotFeature = (value: string): value is PilotFeature =>
  (PILOT_FEATURES as readonly string[]).includes(value);

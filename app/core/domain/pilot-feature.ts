// Pilot features are new behaviour that each user can switch on or off for themselves in the
// settings. Each feature has a default, which applies until the user makes a choice of their own.
//
// To end a pilot, remove its key here. Rows that still hold it are ignored.

// Whether a feature is on for users who have not chosen.
const DEFAULTS = {
  // List, week and month views of the calendar page, with FullCalendar.
  "fullcalendar-views": false,
  // Native date and time inputs instead of separate fields for day, month, year, hour and minute.
  "native-date-time": true,
  // The judge enters the shortest a proposed time slot may be (Mindestdauer) with the Aktenzeichen.
  "min-duration": false,
} as const satisfies Record<string, boolean>;

export type PilotFeature = keyof typeof DEFAULTS;

export const PILOT_FEATURES = Object.keys(DEFAULTS) as PilotFeature[];

export const isPilotFeature = (value: string): value is PilotFeature =>
  (PILOT_FEATURES as readonly string[]).includes(value);

// What a user chose for one feature.
export type PilotFeatureChoice = { feature: string; enabled: boolean };

// The features that are on for a user with these choices: what they chose, else the default.
// Choices for features that no longer exist are ignored.
export function enabledPilotFeatures(choices: readonly PilotFeatureChoice[]): PilotFeature[] {
  return PILOT_FEATURES.filter(
    (feature) => choices.find((choice) => choice.feature === feature)?.enabled ?? DEFAULTS[feature],
  );
}

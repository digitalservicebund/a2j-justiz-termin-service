// Pilot features are new behaviour that we try out. They are switched in code, here, for everyone
// alike: users do not choose them. That is a product decision, as feature toggles are not meant as
// end-user UX. If a pilot should differ per court later, that is a backend configuration, not a
// setting of the judge.
//
// A feature that is off keeps its code, but nothing reaches it. To end a pilot, remove its key
// here and the code that asks for it. The tables with the former choices of users are not read
// any more.

// Whether a feature is on.
const FEATURES = {
  // Native date and time inputs instead of separate fields for day, month, year, hour and minute.
  "native-date-time": true,
  // The judge enters the shortest a proposed time slot may be (Mindestdauer) with the Aktenzeichen.
  "min-duration": false,
} as const satisfies Record<string, boolean>;

export type PilotFeature = keyof typeof FEATURES;

export const PILOT_FEATURES = Object.keys(FEATURES) as PilotFeature[];

export const isPilotFeature = (value: string): value is PilotFeature =>
  (PILOT_FEATURES as readonly string[]).includes(value);

// The features that are on.
export function enabledPilotFeatures(): PilotFeature[] {
  return PILOT_FEATURES.filter((feature) => FEATURES[feature]);
}

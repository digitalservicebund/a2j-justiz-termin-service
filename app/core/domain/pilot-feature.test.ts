import { describe, expect, it } from "vitest";

import { enabledPilotFeatures, isPilotFeature, PILOT_FEATURES } from "./pilot-feature.ts";

describe("enabledPilotFeatures", () => {
  it("switches native date and time inputs on and the Mindestdauer off", () => {
    expect(enabledPilotFeatures()).toEqual(["native-date-time"]);
  });
});

describe("isPilotFeature", () => {
  it("knows every feature and nothing else", () => {
    for (const feature of PILOT_FEATURES) expect(isPilotFeature(feature)).toBe(true);
    expect(isPilotFeature("time-travel")).toBe(false);
  });
});

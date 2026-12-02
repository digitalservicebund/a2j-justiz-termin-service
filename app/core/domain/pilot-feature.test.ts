import { describe, expect, it } from "vitest";

import { enabledPilotFeatures, isPilotFeature, PILOT_FEATURES } from "./pilot-feature.ts";

describe("enabledPilotFeatures", () => {
  it("switches native date and time inputs on for a user who has not chosen", () => {
    expect(enabledPilotFeatures([])).toEqual(["native-date-time"]);
  });

  it("keeps a feature on that the user switched on", () => {
    expect(enabledPilotFeatures([{ feature: "native-date-time", enabled: true }])).toEqual([
      "native-date-time",
    ]);
  });

  it("keeps a feature off that the user switched off, against the default", () => {
    expect(enabledPilotFeatures([{ feature: "native-date-time", enabled: false }])).toEqual([]);
  });

  it("ignores choices for features that no longer exist", () => {
    expect(
      enabledPilotFeatures([
        { feature: "time-travel", enabled: true },
        { feature: "native-date-time", enabled: false },
      ]),
    ).toEqual([]);
  });
});

describe("isPilotFeature", () => {
  it("knows every feature and nothing else", () => {
    for (const feature of PILOT_FEATURES) expect(isPilotFeature(feature)).toBe(true);
    expect(isPilotFeature("time-travel")).toBe(false);
  });
});

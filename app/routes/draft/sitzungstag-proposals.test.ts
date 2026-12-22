import { describe, expect, it } from "vitest";

import type { HearingSchedule } from "~/core/domain/sitzungstag";

import { dayOption, groupProposals, proposeSitzungstage } from "./sitzungstag-proposals";

const time = (value: string) => Temporal.PlainTime.from(value);
const hours = (start: string, end: string) => ({ start: time(start), end: time(end) });
const day = (value: string) => Temporal.PlainDate.from(value);
// Tuesday 15 December 2026, as in the design.
const today = day("2026-12-15");

// Tuesdays with the general hours, Thursdays with hours of their own.
const schedule: HearingSchedule = {
  hours: hours("09:00", "15:00"),
  sitzungstage: [
    { weekday: 2, hours: null },
    { weekday: 4, hours: hours("08:30", "12:00") },
  ],
};

describe("proposeSitzungstage", () => {
  it("proposes the Sitzungstage from today on, with their hearing hours", () => {
    const days = proposeSitzungstage(schedule, today);

    expect(days.slice(0, 3)).toEqual([
      { day: day("2026-12-15"), hours: hours("09:00", "15:00") },
      { day: day("2026-12-17"), hours: hours("08:30", "12:00") },
      { day: day("2026-12-22"), hours: hours("09:00", "15:00") },
    ]);
  });

  it("goes on to the end of the year after the open months", () => {
    const days = proposeSitzungstage(schedule, today);

    expect(days.at(-1)?.day).toEqual(day("2028-12-28"));
  });

  it("gives a Sitzungstag without any hearing hours the whole day", () => {
    const days = proposeSitzungstage({ ...schedule, hours: null }, today);

    expect(days.slice(0, 2)).toEqual([
      { day: day("2026-12-15"), hours: hours("00:00", "23:59") },
      { day: day("2026-12-17"), hours: hours("08:30", "12:00") },
    ]);
  });

  it("proposes nothing without Sitzungstage", () => {
    expect(proposeSitzungstage({ ...schedule, sitzungstage: [] }, today)).toEqual([]);
  });
});

describe("groupProposals", () => {
  const groups = groupProposals(proposeSitzungstage(schedule, today), today);

  it("shows the first six months, then the rest of that year and the whole next year", () => {
    expect(groups.open.map(({ label }) => label)).toEqual([
      "Dezember 2026",
      "Januar 2027",
      "Februar 2027",
      "März 2027",
      "April 2027",
      "Mai 2027",
    ]);
    expect(groups.folded.map(({ label }) => label)).toEqual(["Juni bis Dezember 2027", "2028"]);
    expect(groups.folded[0]?.months.map(({ label }) => label)).toEqual([
      "Juni 2027",
      "Juli 2027",
      "August 2027",
      "September 2027",
      "Oktober 2027",
      "November 2027",
      "Dezember 2027",
    ]);
    expect(groups.folded[0]?.months[0]?.days[0]?.day).toEqual(day("2027-06-01"));
    expect(groups.folded[1]?.months).toHaveLength(12);
  });

  it("folds a whole year first when the open months end in December", () => {
    const july = day("2027-07-01");
    const later = groupProposals(proposeSitzungstage(schedule, july), july);

    expect(later.open.at(-1)?.label).toBe("Dezember 2027");
    expect(later.folded.map(({ label }) => label)).toEqual(["2028", "2029"]);
  });

  it("leaves out a month and an accordion without a day", () => {
    const tuesday = [{ day: day("2027-07-06") }];

    expect(groupProposals(tuesday, today)).toEqual({
      open: [],
      folded: [
        {
          key: "restliches-jahr",
          label: "Juni bis Dezember 2027",
          months: [{ key: "2027-07", label: "Juli 2027", days: tuesday }],
        },
      ],
    });
  });
});

describe("dayOption", () => {
  it("names the day", () => {
    expect(dayOption(today, { holiday: undefined, added: [] })).toEqual({
      key: "2026-12-15",
      label: "15. Dezember 2026, Dienstag",
    });
  });

  it("names a holiday and the time slots the day already has", () => {
    const option = dayOption(today, {
      holiday: { name: "Fronleichnam", certain: false },
      added: ["09:00 bis 10:00", "14:00 bis 15:00"],
    });

    expect(option.label).toBe(
      "15. Dezember 2026, Dienstag (möglicherweise Feiertag: Fronleichnam; bereits hinzugefügt: 09:00 bis 10:00, 14:00 bis 15:00)",
    );
  });
});

import { describe, expect, it } from "vitest";

import {
  FALLBACK_HOURS,
  firstSuggestionCount,
  suggestNextSlot,
  suggestSlots,
  windowLength,
  type DayRange,
  type SuggestionContext,
} from "./slot-suggestions.ts";

const at = (hour: number, minute = 0) => hour * 60 + minute;

const range = (date: string, from: number, to: number): DayRange => ({
  date,
  start: at(from),
  end: at(to),
});

// Tuesday, 1 December 2026. Ten working days later is Tuesday, 15 December.
const base: SuggestionContext = {
  today: "2026-12-01",
  minDurationMinutes: 30,
  slowInvitations: false,
  hours: FALLBACK_HOURS,
  existing: [],
  rejected: [],
  busy: [],
  openOffers: [],
};

const context = (overrides: Partial<SuggestionContext>) => ({ ...base, ...overrides });

describe("windowLength", () => {
  it("is twice the minimum duration", () => {
    expect(windowLength(45)).toBe(90);
    expect(windowLength(120)).toBe(240);
  });

  it("is at least an hour", () => {
    expect(windowLength(15)).toBe(60);
  });
});

describe("firstSuggestionCount", () => {
  it("is four, one more for every three guests and at most eight", () => {
    expect(firstSuggestionCount(0)).toBe(4);
    expect(firstSuggestionCount(2)).toBe(4);
    expect(firstSuggestionCount(3)).toBe(5);
    expect(firstSuggestionCount(9)).toBe(7);
    expect(firstSuggestionCount(30)).toBe(8);
  });
});

describe("suggestNextSlot", () => {
  it("starts ten working days after today, at the start of the hours", () => {
    expect(suggestNextSlot(base)).toEqual(range("2026-12-15", 9, 10));
  });

  it("starts fifteen working days ahead when a guest is invited through the ERV or by link", () => {
    expect(suggestNextSlot(context({ slowInvitations: true }))).toEqual(range("2026-12-22", 9, 10));
  });

  it("only uses the judge's Sitzungstage", () => {
    const hours = [{ weekday: 4 as const, start: at(8, 30), end: at(12) }];
    expect(suggestNextSlot(context({ hours, minDurationMinutes: 90 }))).toEqual({
      date: "2026-12-17",
      start: at(8, 30),
      end: at(11, 30),
    });
  });

  it("keeps the window within a block that is shorter than two minimum durations", () => {
    const hours = [{ weekday: 2 as const, start: at(9), end: at(10) }];
    expect(suggestNextSlot(context({ hours, minDurationMinutes: 45 }))).toEqual(
      range("2026-12-15", 9, 10),
    );
  });

  it("suggests nothing in a block shorter than the minimum duration", () => {
    const hours = [{ weekday: 2 as const, start: at(9), end: at(10) }];
    expect(suggestNextSlot(context({ hours, minDurationMinutes: 75 }))).toBeUndefined();
  });

  it("moves to the quarter-hour grid", () => {
    const hours = [{ weekday: 2 as const, start: at(9, 5), end: at(12, 50) }];
    expect(suggestNextSlot(context({ hours }))).toEqual({
      date: "2026-12-15",
      start: at(9, 15),
      end: at(10, 15),
    });
  });

  it("leaves out confirmed appointments", () => {
    const busy = [{ date: "2026-12-15", start: at(8), end: at(9, 30) }];
    expect(suggestNextSlot(context({ busy }))).toEqual({
      date: "2026-12-15",
      start: at(9, 30),
      end: at(10, 30),
    });
  });

  it("never overlaps a slot the judge deleted, but may touch it", () => {
    const rejected = [range("2026-12-15", 9, 10)];
    expect(suggestNextSlot(context({ rejected }))).toEqual(range("2026-12-15", 10, 11));
  });

  it("never overlaps a slot the draft already has", () => {
    // The whole first week of the horizon is taken. The next suggestion goes to the week after, on
    // a new weekday and in the afternoon, which the draft has none of.
    const existing = ["15", "16", "17", "18"].map((day) => range(`2026-12-${day}`, 9, 18));
    expect(suggestNextSlot(context({ existing }))).toEqual(range("2026-12-21", 17, 18));
  });

  it("prefers a window no other open Terminumfrage offers", () => {
    const openOffers = [{ ...range("2026-12-15", 9, 12), weight: 0.25 }];
    expect(suggestNextSlot(context({ openOffers }))).toEqual(range("2026-12-15", 17, 18));
  });

  it("prefers the open offer that is least likely to become an appointment", () => {
    // Every working day of the horizon is offered elsewhere: Tuesdays by a survey with two slots
    // left, all other days by one with five.
    const hours = [
      { weekday: 2 as const, start: at(9), end: at(10) },
      { weekday: 3 as const, start: at(9), end: at(10) },
    ];
    const openOffers = Array.from({ length: 12 * 7 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 11, 15 + index)).toISOString().slice(0, 10);
      const tuesday = new Date(`${date}T00:00:00Z`).getUTCDay() === 2;
      return { ...range(date, 9, 10), weight: tuesday ? 1 / 2 : 1 / 5 };
    });
    expect(suggestNextSlot(context({ hours, openOffers }))).toEqual(range("2026-12-16", 9, 10));
  });

  it("does not offer a time that more than two other open Terminumfragen offer", () => {
    const hours = [{ weekday: 2 as const, start: at(9), end: at(10) }];
    const offers = (date: string, count: number) =>
      Array.from({ length: count }, () => ({ ...range(date, 9, 10), weight: 0.1 }));
    const openOffers = [...offers("2026-12-15", 3), ...offers("2026-12-22", 2)];
    expect(suggestNextSlot(context({ hours, openOffers }))).toEqual(range("2026-12-29", 9, 10));
  });

  it("looks up to twelve weeks ahead when the first eight are full", () => {
    // Eight weeks from 15 December end on Monday, 8 February 2027.
    const busy = Array.from({ length: 8 * 7 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 11, 15 + index)).toISOString().slice(0, 10);
      return range(date, 0, 24);
    });
    expect(suggestNextSlot(context({ busy }))).toEqual(range("2027-02-09", 9, 10));
  });

  it("suggests nothing when twelve weeks are full", () => {
    const busy = Array.from({ length: 12 * 7 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 11, 15 + index)).toISOString().slice(0, 10);
      return range(date, 0, 24);
    });
    expect(suggestNextSlot(context({ busy }))).toBeUndefined();
  });
});

describe("suggestSlots", () => {
  it("spreads the slots over weeks, weekdays and both halves of the day", () => {
    expect(suggestSlots(base, 4)).toEqual([
      range("2026-12-15", 9, 10),
      range("2026-12-21", 17, 18),
      range("2026-12-30", 9, 10),
      range("2027-01-07", 17, 18),
    ]);
  });

  it("counts the slots the draft already has when spreading", () => {
    // The draft has a Tuesday morning in the first week, so the first suggestion goes elsewhere.
    expect(suggestSlots(context({ existing: [range("2026-12-15", 9, 10)] }), 1)).toEqual([
      range("2026-12-21", 17, 18),
    ]);
  });

  it("stops when there is nothing left to suggest", () => {
    const hours = [{ weekday: 2 as const, start: at(9), end: at(10) }];
    // Twelve weeks of Tuesdays, one window each.
    expect(suggestSlots(context({ hours }), 20)).toHaveLength(12);
  });
});

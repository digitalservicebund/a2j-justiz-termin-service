import { describe, expect, it } from "vitest";

import { MAX_UNIVERSAL_GUESTS, stateAfterAnswer, type SurveyState } from "./survey.ts";

// Times on one day, as UTC hours and minutes: at("11:30").
const at = (time: string) => Temporal.Instant.from(`2026-09-17T${time}:00Z`);
const range = (start: string, end: string) => ({ start: at(start), end: at(end) });
const window = (slotId: string, start: string, end: string) => ({ slotId, ...range(start, end) });

// Two slots: s1 from 11:00 to 15:00, s2 from 16:00 to 18:00.
const state = (overrides: Partial<SurveyState> = {}): SurveyState => ({
  open: true,
  alreadyAnswered: false,
  minDurationMinutes: null,
  slots: [
    { id: "s1", ...range("11:00", "15:00") },
    { id: "s2", ...range("16:00", "18:00") },
  ],
  // Two invited guests, one of whom has not answered yet.
  invited: 2,
  waitingFor: 1,
  finishedNotified: false,
  // An answer through a personal link.
  universalGuests: null,
  ...overrides,
});

const finished = (
  overrides: Partial<SurveyState>,
  availability = [window("s1", "11:00", "15:00")],
) => {
  const result = stateAfterAnswer(state(overrides), availability);
  return result.ok ? result.answer.finished : "rejected";
};

describe("stateAfterAnswer", () => {
  it("rejects an answer to a Terminanfrage that is not open", () => {
    expect(stateAfterAnswer(state({ open: false }), [window("s1", "11:00", "15:00")])).toEqual({
      ok: false,
      reason: "closed",
    });
  });

  it("rejects a second answer from a personal link", () => {
    expect(
      stateAfterAnswer(state({ alreadyAnswered: true }), [window("s1", "11:00", "15:00")]),
    ).toEqual({ ok: false, reason: "answered" });
  });

  it("checks that the Terminanfrage is open before anything else", () => {
    expect(stateAfterAnswer(state({ open: false, alreadyAnswered: true }), [])).toEqual({
      ok: false,
      reason: "closed",
    });
  });

  it("takes guests through the universal link up to the limit", () => {
    const answer = [window("s1", "11:00", "15:00")];

    expect(stateAfterAnswer(state({ universalGuests: 0 }), answer).ok).toBe(true);
    expect(stateAfterAnswer(state({ universalGuests: MAX_UNIVERSAL_GUESTS - 1 }), answer).ok).toBe(
      true,
    );
    expect(stateAfterAnswer(state({ universalGuests: MAX_UNIVERSAL_GUESTS }), answer)).toEqual({
      ok: false,
      reason: "full",
    });
  });

  it("does not limit answers through personal links", () => {
    expect(
      stateAfterAnswer(state({ universalGuests: null }), [window("s1", "11:00", "15:00")]).ok,
    ).toBe(true);
  });

  it("rejects a closed Terminanfrage before a full universal link", () => {
    expect(
      stateAfterAnswer(state({ open: false, universalGuests: MAX_UNIVERSAL_GUESTS }), [
        window("s1", "11:00", "15:00"),
      ]),
    ).toEqual({ ok: false, reason: "closed" });
  });

  it("rejects a window outside the proposed slots", () => {
    expect(stateAfterAnswer(state(), [window("s1", "10:00", "12:00")])).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("rejects a window shorter than the minimum duration", () => {
    expect(
      stateAfterAnswer(state({ minDurationMinutes: 90 }), [window("s1", "11:00", "12:00")]),
    ).toEqual({ ok: false, reason: "unavailable" });
  });

  it("answers every offered slot and keeps the windows within them", () => {
    const result = stateAfterAnswer(state(), [
      window("s1", "12:00", "13:00"),
      window("s1", "12:30", "14:00"),
    ]);

    expect(result).toEqual({
      ok: true,
      answer: {
        responses: [
          { slotId: "s1", available: true },
          { slotId: "s2", available: false },
        ],
        windows: [window("s1", "12:00", "14:00")],
        finished: null,
      },
    });
  });

  it('answers with "not available" in every slot when the guest has time in none', () => {
    const result = stateAfterAnswer(state(), []);

    expect(result).toEqual({
      ok: true,
      answer: {
        responses: [
          { slotId: "s1", available: false },
          { slotId: "s2", available: false },
        ],
        windows: [],
        finished: null,
      },
    });
  });

  describe("finished", () => {
    it("is not finished while an invited guest has not answered", () => {
      expect(finished({ invited: 2, waitingFor: 1 })).toBeNull();
    });

    it("is finished when the last invited guest answers", () => {
      expect(finished({ invited: 2, waitingFor: 0 })).toBe("all-answered");
    });

    it("is not finished when the answers leave no window for everyone", () => {
      expect(finished({ invited: 2, waitingFor: 1 }, [])).toBeNull();
      expect(finished({ invited: 1, waitingFor: 0 }, [])).toBe("all-answered");
    });

    it("never counts guests of the universal link as everyone", () => {
      expect(finished({ invited: 0, waitingFor: 0 })).toBeNull();
      expect(finished({ invited: 0, waitingFor: 0 }, [])).toBeNull();
    });

    it("is not reported again once the judge was told", () => {
      expect(finished({ invited: 2, waitingFor: 0, finishedNotified: true })).toBeNull();
    });

    it("leaves a rejected answer without an outcome", () => {
      expect(finished({ open: false, waitingFor: 0 })).toBe("rejected");
    });
  });
});

import { describe, expect, it } from "vitest";

import { toAnsweredSlot, type SlotResponse } from "./availability.ts";
import {
  answerOf,
  openProgress,
  sharedInfo,
  sharedInfoByParticipant,
  SHARED_INFO_LABEL,
} from "./shared-answers.ts";

const at = (hour: number) =>
  Temporal.Instant.from(`2099-11-09T${String(hour).padStart(2, "0")}:00:00Z`);
const slot = { id: "s1", start: at(9), end: at(13) };
const other = { id: "s2", start: at(14), end: at(16) };

const response = (participantId: string, ...windows: Array<[number, number]>): SlotResponse => ({
  participantId,
  name: participantId,
  available: windows.length > 0,
  windows: windows.map(([start, end]) => ({ start: at(start), end: at(end) })),
});

describe("answerOf", () => {
  const answered = toAnsweredSlot(slot, [
    response("whole", [9, 13]),
    response("part", [10, 11], [12, 13]),
    response("none"),
  ]);

  it("tells a whole, a narrowed and a missing availability apart", () => {
    expect(answerOf(answered, "whole")).toEqual({
      state: "available",
      windows: [{ start: at(9), end: at(13) }],
    });
    expect(answerOf(answered, "part")).toEqual({
      state: "partial",
      windows: [
        { start: at(10), end: at(11) },
        { start: at(12), end: at(13) },
      ],
    });
    expect(answerOf(answered, "none")).toEqual({ state: "unavailable", windows: [] });
  });

  it("knows a person without an answer for the slot", () => {
    expect(answerOf(answered, "someone else")).toEqual({ state: "unanswered", windows: [] });
  });

  it("counts windows that touch as one that covers the slot", () => {
    const touching = toAnsweredSlot(slot, [response("p", [9, 11], [11, 13])]);
    expect(answerOf(touching, "p").state).toBe("available");
  });
});

describe("sharedInfo", () => {
  it.each([
    [false, false, false, "noAnswer", "Keine Rückmeldung"],
    [false, true, true, "noAnswer", "Keine Rückmeldung"],
    [true, false, false, "nothing", "Keine Angaben geteilt"],
    [true, true, false, "availability", "Verfügbarkeiten"],
    [true, false, true, "absences", "Abwesenheiten"],
    [true, true, true, "both", "Verfügbarkeiten, Abwesenheiten"],
  ] as const)(
    "answered %s, available %s, Abwesenheiten %s is %s",
    (answered, available, absences, info, label) => {
      expect(sharedInfo({ answered, available, absences })).toBe(info);
      expect(SHARED_INFO_LABEL[info]).toBe(label);
    },
  );

  it("works it out per person from the answers of all slots", () => {
    const slots = [
      toAnsweredSlot(slot, [response("a"), response("b")]),
      toAnsweredSlot(other, [response("a", [14, 15])]),
    ];

    expect(sharedInfoByParticipant(slots, ["a", "b", "c"], new Set(["b"]))).toEqual(
      new Map([
        ["a", "availability"],
        ["b", "absences"],
        ["c", "noAnswer"],
      ]),
    );
  });
});

describe("openProgress", () => {
  const slots = [toAnsweredSlot(slot, [response("a", [9, 13]), response("link")])];
  const none = [toAnsweredSlot(slot, [])];

  it("waits for nobody once everyone listed answered, even past the Rückmeldedatum", () => {
    expect(openProgress({ slots, guestIds: ["a"], deadlineReached: true })).toBe("allShared");
  });

  it("names a reached Rückmeldedatum while someone listed has not answered", () => {
    expect(openProgress({ slots, guestIds: ["a", "b"], deadlineReached: true })).toBe(
      "deadlineReached",
    );
  });

  it("knows when nobody answered", () => {
    expect(openProgress({ slots: none, guestIds: ["a"], deadlineReached: false })).toBe(
      "noAnswers",
    );
    expect(openProgress({ slots: none, guestIds: [], deadlineReached: false })).toBe("noAnswers");
  });

  it("waits while some answered, also when only the general link was used", () => {
    expect(openProgress({ slots, guestIds: ["a", "b"], deadlineReached: false })).toBe("waiting");
    expect(openProgress({ slots, guestIds: [], deadlineReached: false })).toBe("waiting");
  });
});

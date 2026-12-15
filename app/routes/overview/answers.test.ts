import { describe, expect, it } from "vitest";

import { toAnsweredSlot, type SlotResponse } from "~/core/domain/availability";

import {
  answerLabel,
  peopleOf,
  personAnswers,
  personRows,
  slotAnswerRows,
  slotRows,
} from "./answers";
import type { GuestRow } from "./guests";

// 10:00 to 14:00 and 15:00 to 17:00 Berlin time in November are an hour earlier in UTC.
const s1 = {
  id: "s1",
  start: Temporal.Instant.from("2099-11-09T09:00:00Z"),
  end: Temporal.Instant.from("2099-11-09T13:00:00Z"),
};
const s2 = {
  id: "s2",
  start: Temporal.Instant.from("2099-11-02T14:00:00Z"),
  end: Temporal.Instant.from("2099-11-02T16:00:00Z"),
};

const guest = (id: string, extra: Partial<GuestRow> = {}): GuestRow => ({
  id,
  email: `${id}@example.com`,
  safeId: null,
  name: null,
  ervPdf: null,
  failed: false,
  invitations: [{ label: "Per E-Mail eingeladen", state: "sent", at: "heute" }],
  ...extra,
});

const yes = (participantId: string, name = participantId): SlotResponse => ({
  participantId,
  name,
  available: true,
  windows: [{ start: s1.start, end: s1.end }],
});

describe("answerLabel", () => {
  it("words each answer, with the times of a narrowed one", () => {
    expect(answerLabel({ state: "available", windows: [] })).toBe("Verfügbar");
    expect(answerLabel({ state: "unavailable", windows: [] })).toBe("Nicht verfügbar");
    expect(answerLabel({ state: "unanswered", windows: [] })).toBe("Keine Rückmeldung");
    expect(
      answerLabel({
        state: "partial",
        windows: [
          {
            start: Temporal.Instant.from("2099-11-09T09:00:00Z"),
            end: Temporal.Instant.from("2099-11-09T10:00:00Z"),
          },
          {
            start: Temporal.Instant.from("2099-11-09T11:30:00Z"),
            end: Temporal.Instant.from("2099-11-09T13:00:00Z"),
          },
        ],
      }),
    ).toBe("Verfügbar von 10:00 bis 11:00 und von 12:30 bis 14:00");
  });
});

describe("peopleOf", () => {
  it("lists the guests, then everyone who answered behind the general link once", () => {
    const slots = [
      toAnsweredSlot(s1, [yes("g1"), yes("u1", "Person D")]),
      toAnsweredSlot(s2, [yes("u1", "Person D"), yes("u2", "Person E")]),
    ];

    expect(
      peopleOf([guest("g1"), guest("g2")], slots).map(({ id, name, viaGeneralLink }) => [
        id,
        name,
        viaGeneralLink,
      ]),
    ).toEqual([
      ["g1", null, false],
      ["g2", null, false],
      ["u1", "Person D", true],
      ["u2", "Person E", true],
    ]);
  });
});

describe("personRows", () => {
  it("says what each shared and which invitation needs the judge", () => {
    const guests = [
      guest("g1", {
        failed: true,
        invitations: [
          { label: "Per E-Mail: nicht gesendet", state: "failed", at: "heute", resend: "email" },
        ],
      }),
      guest("g2", { invitations: [] }),
      guest("g3"),
    ];
    const slots = [toAnsweredSlot(s1, [yes("g3"), yes("u1", "Person D")])];

    expect(personRows("a1", guests, slots, new Set(["g3"]))).toEqual([
      expect.objectContaining({
        id: "g1",
        shared: "Keine Rückmeldung",
        invitation: "failed",
        resend: ["email"],
        href: "/overview/a1/verfahrensbeteiligte/g1/angaben",
      }),
      expect.objectContaining({ id: "g2", invitation: "none", resend: [] }),
      expect.objectContaining({
        id: "g3",
        shared: "Verfügbarkeiten, Abwesenheiten",
        invitation: null,
      }),
      expect.objectContaining({
        id: "u1",
        shared: "Verfügbarkeiten",
        invitation: null,
        resend: [],
      }),
    ]);
  });
});

describe("slotRows and slotAnswerRows", () => {
  it("list the slots by start, linking to each", () => {
    expect(slotRows("a1", [s1, s2])).toEqual([
      {
        key: "s2",
        date: "Montag, 2. November 2099",
        time: "15:00 bis 17:00",
        href: "/overview/a1/zeitfenster/s2/rueckmeldungen",
      },
      {
        key: "s1",
        date: "Montag, 9. November 2099",
        time: "10:00 bis 14:00",
        href: "/overview/a1/zeitfenster/s1/rueckmeldungen",
      },
    ]);
  });

  it("give the answer of one person per slot", () => {
    const slots = [toAnsweredSlot(s1, [yes("g1")]), toAnsweredSlot(s2, [])];

    expect(slotAnswerRows(slots, "g1").map(({ id, status }) => [id, status])).toEqual([
      ["s2", "Keine Rückmeldung"],
      ["s1", "Verfügbar"],
    ]);
  });

  it("give the answer of everyone for one slot", () => {
    const slot = toAnsweredSlot(s1, [
      yes("g1"),
      { participantId: "g2", name: "g2", available: false, windows: [] },
    ]);

    expect(
      personAnswers(slot, peopleOf([guest("g1"), guest("g2"), guest("g3")], [slot])).map(
        ({ id, status }) => [id, status],
      ),
    ).toEqual([
      ["g1", "Verfügbar"],
      ["g2", "Nicht verfügbar"],
      ["g3", "Keine Rückmeldung"],
    ]);
  });
});

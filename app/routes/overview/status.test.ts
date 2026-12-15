import { describe, expect, it } from "vitest";

import { describeStatus, overviewState } from "./status";

// 15:30 Berlin time in November is 14:30 UTC; Monday 9 November 2026.
const slot = {
  start: Temporal.Instant.from("2026-11-09T14:30:00Z"),
  end: Temporal.Instant.from("2026-11-09T15:30:00Z"),
};
const before = Temporal.Instant.from("2026-11-01T12:00:00Z");

const openWith = (deadline: string | null) => ({
  status: "open" as const,
  confirmedSlot: null,
  responseDeadline: deadline ? Temporal.PlainDate.from(deadline) : null,
});

describe("describeStatus", () => {
  it("marks drafts as grey", () => {
    expect(describeStatus({ status: "draft", confirmedSlot: null })).toEqual({
      type: "custom-grey",
      icon: { set: "kern", name: "edit" },
      text: "Entwurf",
    });
  });

  it("marks open appointments as waiting for replies", () => {
    expect(describeStatus({ status: "open", confirmedSlot: null })).toEqual({
      type: "info",
      icon: { set: "kern", name: "info" },
      text: "0 Rückmeldungen",
    });
  });

  it("counts the answers of an open appointment", () => {
    const open = { status: "open" as const, confirmedSlot: null };
    expect(describeStatus({ ...open, responses: 1 }).text).toBe("1 Rückmeldung");
    expect(describeStatus({ ...open, responses: 4 }).text).toBe("4 Rückmeldungen");
  });

  it("warns that everyone answered, also past the Rückmeldedatum", () => {
    const allAnswered = { status: "open" as const, confirmedSlot: null, allAnswered: true };
    const expected = {
      type: "warning",
      icon: { set: "kern", name: "warning" },
      text: "Alle haben ihre Verfügbarkeiten angegeben",
    };
    expect(describeStatus({ ...allAnswered, responses: 2 })).toEqual(expected);
    expect(
      describeStatus(
        { ...allAnswered, responseDeadline: Temporal.PlainDate.from("2026-11-30") },
        Temporal.Instant.from("2026-12-24T12:00:00+01:00"),
      ),
    ).toEqual(expected);
  });

  it("shows the date of an upcoming confirmed appointment in Berlin time", () => {
    expect(describeStatus({ status: "confirmed", confirmedSlot: slot }, before)).toEqual({
      type: "success",
      icon: { set: "kern", name: "success" },
      text: "Montag, 9. November 2026 um 15:30",
    });
  });

  it("greys out a confirmed appointment that is over, with a history icon", () => {
    const after = Temporal.Instant.from("2026-11-09T15:31:00Z");
    expect(describeStatus({ status: "confirmed", confirmedSlot: slot }, after)).toEqual({
      type: "custom-grey",
      icon: { set: "a2j", name: "history" },
      text: "Montag, 9. November 2026 um 15:30",
    });
  });

  it("keeps a confirmed appointment highlighted while it is running", () => {
    const during = Temporal.Instant.from("2026-11-09T15:00:00Z");
    expect(describeStatus({ status: "confirmed", confirmedSlot: slot }, during).type).toBe(
      "success",
    );
  });

  it("uses Berlin summer time for the displayed time", () => {
    const summer = {
      start: Temporal.Instant.from("2026-08-03T11:30:00Z"),
      end: Temporal.Instant.from("2026-08-03T12:30:00Z"),
    };
    expect(
      describeStatus(
        { status: "confirmed", confirmedSlot: summer },
        Temporal.Instant.from("2026-07-01T12:00:00Z"),
      ).text,
    ).toBe("Montag, 3. August 2026 um 13:30");
  });
  describe("Rückmeldedatum", () => {
    it("warns about an open appointment from 00:00 Berlin time on the day after the deadline", () => {
      expect(
        describeStatus(openWith("2026-11-30"), Temporal.Instant.from("2026-12-01T00:00:00+01:00")),
      ).toEqual({
        type: "warning",
        icon: { set: "kern", name: "warning" },
        text: "Rückmeldedatum erreicht",
      });
      expect(
        describeStatus(openWith("2026-11-30"), Temporal.Instant.from("2026-12-24T12:00:00+01:00")),
      ).toEqual({
        type: "warning",
        icon: { set: "kern", name: "warning" },
        text: "Rückmeldedatum erreicht",
      });
    });

    it("is still open at 23:59 Berlin time on the deadline day", () => {
      expect(
        describeStatus(openWith("2026-11-30"), Temporal.Instant.from("2026-11-30T23:59:59+01:00")),
      ).toEqual({
        type: "info",
        icon: { set: "kern", name: "info" },
        text: "0 Rückmeldungen",
      });
    });

    it("is open before the deadline", () => {
      expect(describeStatus(openWith("2026-11-30"), before).type).toBe("info");
    });

    it("goes by the Berlin day, not the UTC day", () => {
      // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
      expect(
        describeStatus(openWith("2026-11-30"), Temporal.Instant.from("2026-11-30T23:30:00Z")).text,
      ).toBe("Rückmeldedatum erreicht");
    });

    it("never reaches a deadline an appointment does not have", () => {
      expect(
        describeStatus(openWith(null), Temporal.Instant.from("2099-01-01T12:00:00Z")).type,
      ).toBe("info");
      expect(
        describeStatus(
          { status: "open", confirmedSlot: null },
          Temporal.Instant.from("2099-01-01T12:00:00Z"),
        ).type,
      ).toBe("info");
    });

    it("leaves the other states as they are", () => {
      const late = Temporal.Instant.from("2099-01-01T12:00:00Z");
      expect(
        describeStatus(
          {
            status: "draft",
            confirmedSlot: null,
            responseDeadline: Temporal.PlainDate.from("2026-11-30"),
          },
          late,
        ).text,
      ).toBe("Entwurf");
      expect(
        describeStatus(
          {
            status: "confirmed",
            confirmedSlot: slot,
            responseDeadline: Temporal.PlainDate.from("2026-11-30"),
          },
          before,
        ),
      ).toEqual({
        type: "success",
        icon: { set: "kern", name: "success" },
        text: "Montag, 9. November 2026 um 15:30",
      });
    });
  });

  describe("overviewState", () => {
    it("tells upcoming from past by the end of the slot", () => {
      expect(overviewState({ status: "confirmed", confirmedSlot: slot }, before)).toBe("upcoming");
      expect(
        overviewState(
          { status: "confirmed", confirmedSlot: slot },
          Temporal.Instant.from("2026-11-09T15:31:00Z"),
        ),
      ).toBe("past");
    });

    it("tells an open appointment past its Rückmeldedatum from one still waiting", () => {
      expect(overviewState(openWith("2026-11-30"), before)).toBe("open");
      expect(
        overviewState(openWith("2026-11-30"), Temporal.Instant.from("2026-12-01T12:00:00Z")),
      ).toBe("deadline-reached");
    });
  });
});

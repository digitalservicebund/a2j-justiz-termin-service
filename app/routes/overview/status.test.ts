import { describe, expect, it } from "vitest";

import { describeStatus } from "./status";

// 15:30 Berlin time in November is 14:30 UTC; Monday 9 November 2026.
const slot = {
  start: new Date("2026-11-09T14:30:00Z"),
  end: new Date("2026-11-09T15:30:00Z"),
};
const before = new Date("2026-11-01T12:00:00Z");

const openWith = (responseDeadline: string | null) => ({
  status: "open" as const,
  confirmedSlot: null,
  responseDeadline,
});

describe("describeStatus", () => {
  it("marks drafts as grey", () => {
    expect(describeStatus({ status: "draft", confirmedSlot: null })).toEqual({
      type: "custom-grey",
      text: "Entwurf",
    });
  });

  it("marks open appointments as waiting for replies", () => {
    expect(describeStatus({ status: "open", confirmedSlot: null })).toEqual({
      type: "info",
      text: "Offen für Rückmeldungen",
    });
  });

  it("marks cancelled appointments as a warning, not an error", () => {
    expect(describeStatus({ status: "cancelled", confirmedSlot: null })).toEqual({
      type: "warning",
      text: "Kein Zeitfenster passt",
    });
  });

  it("shows the date of an upcoming confirmed appointment in Berlin time", () => {
    expect(describeStatus({ status: "confirmed", confirmedSlot: slot }, before)).toEqual({
      type: "success",
      text: "Termin ist Montag, 9. November 2026 um 15:30",
    });
  });

  it("greys out a confirmed appointment that is over, without the announcement", () => {
    const after = new Date("2026-11-09T15:31:00Z");
    expect(describeStatus({ status: "confirmed", confirmedSlot: slot }, after)).toEqual({
      type: "custom-grey",
      text: "Montag, 9. November 2026 um 15:30",
    });
  });

  it("keeps a confirmed appointment highlighted while it is running", () => {
    const during = new Date("2026-11-09T15:00:00Z");
    expect(describeStatus({ status: "confirmed", confirmedSlot: slot }, during).type).toBe(
      "success",
    );
  });

  it("uses Berlin summer time for the displayed time", () => {
    const summer = {
      start: new Date("2026-08-03T11:30:00Z"),
      end: new Date("2026-08-03T12:30:00Z"),
    };
    expect(
      describeStatus(
        { status: "confirmed", confirmedSlot: summer },
        new Date("2026-07-01T12:00:00Z"),
      ).text,
    ).toBe("Termin ist Montag, 3. August 2026 um 13:30");
  });
  describe("Rückmeldedatum", () => {
    it("warns about an open appointment from 00:00 Berlin time on the day after the deadline", () => {
      expect(describeStatus(openWith("2026-11-30"), new Date("2026-12-01T00:00:00+01:00"))).toEqual(
        {
          type: "warning",
          text: "Rückmeldedatum erreicht",
        },
      );
      expect(describeStatus(openWith("2026-11-30"), new Date("2026-12-24T12:00:00+01:00"))).toEqual(
        {
          type: "warning",
          text: "Rückmeldedatum erreicht",
        },
      );
    });

    it("is still open at 23:59 Berlin time on the deadline day", () => {
      expect(describeStatus(openWith("2026-11-30"), new Date("2026-11-30T23:59:59+01:00"))).toEqual(
        {
          type: "info",
          text: "Offen für Rückmeldungen",
        },
      );
    });

    it("is open before the deadline", () => {
      expect(describeStatus(openWith("2026-11-30"), before).type).toBe("info");
    });

    it("goes by the Berlin day, not the UTC day", () => {
      // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
      expect(describeStatus(openWith("2026-11-30"), new Date("2026-11-30T23:30:00Z")).text).toBe(
        "Rückmeldedatum erreicht",
      );
    });

    it("never reaches a deadline an appointment does not have", () => {
      expect(describeStatus(openWith(null), new Date("2099-01-01T12:00:00Z")).type).toBe("info");
      expect(
        describeStatus({ status: "open", confirmedSlot: null }, new Date("2099-01-01T12:00:00Z"))
          .type,
      ).toBe("info");
    });

    it("leaves the other states as they are", () => {
      const late = new Date("2099-01-01T12:00:00Z");
      expect(
        describeStatus(
          { status: "draft", confirmedSlot: null, responseDeadline: "2026-11-30" },
          late,
        ).text,
      ).toBe("Entwurf");
      expect(
        describeStatus(
          { status: "cancelled", confirmedSlot: null, responseDeadline: "2026-11-30" },
          late,
        ).text,
      ).toBe("Kein Zeitfenster passt");
      expect(
        describeStatus(
          { status: "confirmed", confirmedSlot: slot, responseDeadline: "2026-11-30" },
          before,
        ),
      ).toEqual({ type: "success", text: "Termin ist Montag, 9. November 2026 um 15:30" });
    });
  });
});

import { describe, expect, it } from "vitest";

import type { AnsweredSlot, FeedAppointment } from "~/core/domain/availability";

import { toCalendarEvents } from "./agenda-calendar-events";

const slot = (id: string, start: string, end: string, names: string[] = []): AnsweredSlot => {
  const times = { start: new Date(start), end: new Date(end) };
  return {
    id,
    ...times,
    responses: names.map((name, index) => ({
      participantId: `p${index}`,
      name,
      available: true,
      windows: [times],
    })),
    remaining: [times],
  };
};

const appointment = (overrides: Partial<FeedAppointment>): FeedAppointment => ({
  id: "a1",
  aktenzeichen: "574 C 1/99",
  courtCode: "B2402",
  calendarSequence: 0,
  confirmed: null,
  slots: [],
  ...overrides,
});

// Monday, 5 January 2099, 06:00 in Berlin.
const now = new Date("2099-01-05T05:00:00Z");

describe("toCalendarEvents", () => {
  it("gives a tentative slot as instants in UTC, with its status, who is available and its page", () => {
    // 09:00 to 12:00 in Berlin, UTC+1 in winter.
    const open = appointment({
      slots: [slot("s1", "2099-01-05T09:00:00+01:00", "2099-01-05T12:00:00+01:00", ["Person A"])],
    });

    expect(toCalendarEvents([open], now)).toEqual([
      {
        id: "s1",
        title: "Verhandlung 574 C 1/99",
        start: "2099-01-05T08:00:00.000Z",
        end: "2099-01-05T11:00:00.000Z",
        path: "/overview/a1",
        status: "tentative",
        statusText: "Vorläufig",
        details: "Verfügbar: Person A",
      },
    ]);
  });

  it("gives a confirmed Terminumfrage as its chosen window, linked to its page", () => {
    const confirmed = appointment({
      id: "a2",
      aktenzeichen: "574 C 2/99",
      confirmed: {
        slotId: "s3",
        start: new Date("2099-01-06T14:00:00+01:00"),
        end: new Date("2099-01-06T15:00:00+01:00"),
      },
      slots: [slot("s3", "2099-01-06T13:00:00+01:00", "2099-01-06T16:00:00+01:00")],
    });

    expect(toCalendarEvents([confirmed], now)).toEqual([
      {
        id: "s3",
        title: "Verhandlung 574 C 2/99",
        start: "2099-01-06T13:00:00.000Z",
        end: "2099-01-06T14:00:00.000Z",
        path: "/overview/a2",
        status: "confirmed",
        statusText: "Bestätigt",
        details: null,
      },
    ]);
  });

  it("splits a slot into what is left and the cancelled gap, as the list of days does", () => {
    const split: AnsweredSlot = {
      ...slot("s4", "2099-01-08T10:00:00+01:00", "2099-01-08T14:00:00+01:00", ["Person A"]),
      remaining: [
        {
          start: new Date("2099-01-08T10:00:00+01:00"),
          end: new Date("2099-01-08T11:00:00+01:00"),
        },
        {
          start: new Date("2099-01-08T13:00:00+01:00"),
          end: new Date("2099-01-08T14:00:00+01:00"),
        },
      ],
    };

    expect(
      toCalendarEvents([appointment({ slots: [split] })], now).map(
        ({ id, start, status, statusText, details }) => ({
          id,
          start,
          status,
          statusText,
          details,
        }),
      ),
    ).toEqual([
      {
        id: "s4-1",
        start: "2099-01-08T09:00:00.000Z",
        status: "tentative",
        statusText: "Vorläufig",
        details: "Verfügbar: Person A",
      },
      {
        id: "s4-2",
        start: "2099-01-08T10:00:00.000Z",
        status: "cancelled",
        statusText: "Abgesagt",
        details: "Nicht alle Verfahrensbeteiligten sind verfügbar.",
      },
      {
        id: "s4-3",
        start: "2099-01-08T12:00:00.000Z",
        status: "tentative",
        statusText: "Vorläufig",
        details: "Verfügbar: Person A",
      },
    ]);
  });

  it("keeps an event shortly after midnight in Berlin as the instant, which is the UTC day before", () => {
    // 00:15 on 7 January in Berlin is 23:15 UTC on the 6th. The browser shows it on the 7th.
    const open = appointment({
      slots: [slot("s5", "2099-01-07T00:15:00+01:00", "2099-01-07T01:15:00+01:00")],
    });

    const [event] = toCalendarEvents([open], now);
    expect(event).toMatchObject({
      start: "2099-01-06T23:15:00.000Z",
      end: "2099-01-07T00:15:00.000Z",
    });
  });

  it("keeps the real length of an event across the switch to summer time", () => {
    // 01:30 CET to 03:30 CEST on 29 March 2099 is one hour, not two.
    const open = appointment({
      slots: [slot("s6", "2099-03-29T01:30:00+01:00", "2099-03-29T03:30:00+02:00")],
    });

    const [event] = toCalendarEvents([open], now);
    expect(event).toMatchObject({
      start: "2099-03-29T00:30:00.000Z",
      end: "2099-03-29T01:30:00.000Z",
    });
  });

  it("leaves out what ended before today, like the list of days, and sorts by start", () => {
    const open = appointment({
      slots: [
        slot("later", "2099-01-09T09:00:00+01:00", "2099-01-09T10:00:00+01:00"),
        slot("past", "2099-01-02T09:00:00+01:00", "2099-01-02T10:00:00+01:00"),
        slot("today", "2099-01-05T00:00:00+01:00", "2099-01-05T01:00:00+01:00"),
      ],
    });

    expect(toCalendarEvents([open], now).map(({ id }) => id)).toEqual(["today", "later"]);
  });

  it("gives no events without appointments", () => {
    expect(toCalendarEvents([], now)).toEqual([]);
  });
});

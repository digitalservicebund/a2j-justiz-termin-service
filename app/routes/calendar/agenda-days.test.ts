import { describe, expect, it } from "vitest";

import {
  remainingWindows,
  type AnsweredSlot,
  type FeedAppointment,
} from "~/core/domain/availability";
import type { TimeRange } from "~/core/domain/time/time-range";

import { buildAgenda } from "./agenda-days";

// Berlin is UTC+1 in winter.
const at = (date: string, time: string) => Temporal.Instant.from(`${date}T${time}:00+01:00`);
const range = (date: string, from: string, to: string) => ({
  start: at(date, from),
  end: at(date, to),
});

// Monday, 14 December 2026, 12:00 in Berlin.
const now = at("2026-12-14", "12:00");

const slot = (
  id: string,
  times: TimeRange,
  answers: Partial<Pick<AnsweredSlot, "responses" | "remaining">> = {},
): AnsweredSlot => ({ id, ...times, responses: [], remaining: [times], ...answers });

const open = (id: string, aktenzeichen: string, slots: AnsweredSlot[]): FeedAppointment => ({
  id,
  aktenzeichen,
  courtCode: "B2402",
  calendarSequence: 0,
  confirmed: null,
  slots,
});

describe("buildAgenda", () => {
  it("lists every slot of an open Terminanfrage as tentative, by day", () => {
    const days = buildAgenda(
      [
        open("a1", "A 1/26", [
          slot("s1", range("2026-12-15", "09:00", "12:00")),
          slot("s2", range("2026-12-16", "13:00", "15:00")),
        ]),
      ],
      now,
    );

    expect(days).toEqual([
      {
        key: "2026-12-15",
        label: "Dienstag, 15. Dezember 2026",
        entries: [
          {
            id: "s1",
            appointmentId: "a1",
            aktenzeichen: "A 1/26",
            time: "09:00 bis 12:00",
            status: "tentative",
            available: [],
          },
        ],
      },
      {
        key: "2026-12-16",
        label: "Mittwoch, 16. Dezember 2026",
        entries: [expect.objectContaining({ id: "s2", time: "13:00 bis 15:00" })],
      },
    ]);
  });

  it("shows a confirmed hearing with the chosen window only", () => {
    const confirmed: FeedAppointment = {
      ...open("a1", "A 1/26", [slot("s1", range("2026-12-15", "09:00", "12:00"))]),
      confirmed: { slotId: "s1", ...range("2026-12-15", "10:00", "11:00") },
    };

    expect(buildAgenda([confirmed], now)[0]?.entries).toEqual([
      expect.objectContaining({ id: "s1", time: "10:00 bis 11:00", status: "confirmed" }),
    ]);
  });

  it("splits a slot into what the answers left and, cancelled, the gap between", () => {
    const answered = slot("s1", range("2026-12-15", "10:00", "14:00"), {
      responses: [
        { participantId: "p1", name: "Person A", available: true, windows: [] },
        { participantId: "p2", name: "Person B", available: false, windows: [] },
      ],
      remaining: [range("2026-12-15", "10:00", "11:00"), range("2026-12-15", "13:00", "14:00")],
    });

    const entries = buildAgenda([open("a1", "A 1/26", [answered])], now)[0]?.entries;

    expect(
      entries?.map(({ id, time, status, available }) => [id, time, status, available]),
    ).toEqual([
      ["s1-1", "10:00 bis 11:00", "tentative", ["Person A"]],
      ["s1-2", "11:00 bis 13:00", "cancelled", []],
      ["s1-3", "13:00 bis 14:00", "tentative", ["Person A"]],
    ]);
  });

  it("marks the times before and after what the answers left as cancelled", () => {
    const answered = slot("s1", range("2026-12-15", "09:00", "13:00"), {
      remaining: [range("2026-12-15", "10:00", "12:00")],
    });

    const entries = buildAgenda([open("a1", "A 1/26", [answered])], now)[0]?.entries;

    expect(entries?.map(({ time, status }) => [time, status])).toEqual([
      ["09:00 bis 10:00", "cancelled"],
      ["10:00 bis 12:00", "tentative"],
      ["12:00 bis 13:00", "cancelled"],
    ]);
  });

  it("keeps the middle as tentative when one person cannot come at the start and another not at the end", () => {
    const times = range("2026-12-15", "10:00", "14:00");
    // Person A is available from 11:00, Person B until 13:00.
    const answers = [
      { slotId: "s1", windows: [range("2026-12-15", "11:00", "14:00")] },
      { slotId: "s1", windows: [range("2026-12-15", "10:00", "13:00")] },
    ];
    const remaining = remainingWindows([{ id: "s1", ...times }], answers).map(({ start, end }) => ({
      start,
      end,
    }));
    const answered = slot("s1", times, {
      responses: [
        { participantId: "p1", name: "Person A", available: true, windows: answers[0]!.windows },
        { participantId: "p2", name: "Person B", available: true, windows: answers[1]!.windows },
      ],
      remaining,
    });

    const entries = buildAgenda([open("a1", "A 1/26", [answered])], now)[0]?.entries;

    expect(entries?.map(({ time, status, available }) => [time, status, available])).toEqual([
      ["10:00 bis 11:00", "cancelled", []],
      ["11:00 bis 13:00", "tentative", ["Person A", "Person B"]],
      ["13:00 bis 14:00", "cancelled", []],
    ]);
  });

  it("keeps a slot the answers left whole as one entry with the id of the slot", () => {
    const entries = buildAgenda(
      [open("a1", "A 1/26", [slot("s1", range("2026-12-15", "09:00", "12:00"))])],
      now,
    )[0]?.entries;

    expect(entries?.map(({ id }) => id)).toEqual(["s1"]);
  });

  it("leaves out a cancelled part that ended on an earlier day", () => {
    // From 22:00 the day before until 09:00 today, with only 08:00 to 09:00 left.
    const answered = slot(
      "s1",
      { start: at("2026-12-13", "22:00"), end: at("2026-12-14", "09:00") },
      { remaining: [range("2026-12-14", "08:00", "09:00")] },
    );

    const entries = buildAgenda([open("a1", "A 1/26", [answered])], now).flatMap(
      (day) => day.entries,
    );

    expect(entries.map(({ time, status }) => [time, status])).toEqual([
      ["08:00 bis 09:00", "tentative"],
    ]);
  });

  it("keeps a slot the answers ruled out, marked as cancelled, with its proposed times", () => {
    const ruledOut = slot("s1", range("2026-12-15", "09:00", "12:00"), {
      responses: [{ participantId: "p1", name: "Person A", available: false, windows: [] }],
      remaining: [],
    });

    expect(buildAgenda([open("a1", "A 1/26", [ruledOut])], now)[0]?.entries).toEqual([
      {
        id: "s1",
        appointmentId: "a1",
        aktenzeichen: "A 1/26",
        time: "09:00 bis 12:00",
        status: "cancelled",
        available: [],
      },
    ]);
  });

  it("starts today, including what already happened today, and leaves out earlier days", () => {
    const days = buildAgenda(
      [
        open("a1", "A 1/26", [
          slot("yesterday", range("2026-12-13", "09:00", "10:00")),
          slot("this-morning", range("2026-12-14", "08:00", "09:00")),
        ]),
      ],
      now,
    );

    expect(days.map(({ key, entries }) => [key, entries.map(({ id }) => id)])).toEqual([
      ["2026-12-14", ["this-morning"]],
    ]);
  });

  it("puts a slot shortly after midnight on its Berlin day, not the UTC day", () => {
    // 00:30 on 16 December in Berlin is still 15 December in UTC.
    const days = buildAgenda(
      [open("a1", "A 1/26", [slot("s1", range("2026-12-16", "00:30", "01:30"))])],
      now,
    );

    expect(days.map(({ key }) => key)).toEqual(["2026-12-16"]);
  });

  it("sorts the events of all Terminanfragen by start", () => {
    const days = buildAgenda(
      [
        open("a1", "B 1/26", [slot("late", range("2026-12-15", "14:00", "15:00"))]),
        open("a2", "A 2/26", [slot("early", range("2026-12-15", "09:00", "10:00"))]),
        open("a3", "A 1/26", [slot("same", range("2026-12-15", "14:00", "15:00"))]),
      ],
      now,
    );

    expect(days[0]?.entries.map(({ id }) => id)).toEqual(["early", "same", "late"]);
  });

  it("is empty without any Terminanfrage", () => {
    expect(buildAgenda([], now)).toEqual([]);
  });
});

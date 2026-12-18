import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type SentQuery } from "~tests/fake-db";

import { readAvailability } from "./availability.server.ts";
import { readTerminanfrageSummary } from "./summary.server.ts";

vi.mock("./availability.server.ts", () => ({ readAvailability: vi.fn() }));

const appointmentRow = {
  aktenzeichen: "574 C 7/26",
  status: "open",
  court_code: null,
  response_deadline: "2026-10-12",
  min_duration_minutes: 60,
  confirmed_start_time: null,
  confirmed_end_time: null,
  created_at: new Date("2026-09-28T12:58:00Z"),
  judge: "Judge A",
};

const participants = [
  {
    id: "u1",
    name: "Guest C",
    email: null,
    safe_id: null,
    type: "universal",
    created_at: new Date("2026-10-06T18:22:00Z"),
  },
  {
    id: "p1",
    name: "Person A",
    email: "person.a@example.com",
    safe_id: null,
    type: "individual",
    created_at: new Date("2026-09-28T12:59:00Z"),
  },
  {
    id: "p2",
    name: null,
    email: null,
    safe_id: "DE.X",
    type: "individual",
    created_at: new Date("2026-09-28T13:00:00Z"),
  },
];

const tableOf = ({ sql }: SentQuery) => /from "(\w+)"/.exec(sql)?.[1] ?? "";

// What each table answers. A table missing here has no rows.
function database(tables: Record<string, unknown[]>) {
  return fakeDb((query) => ({ rows: tables[tableOf(query)] ?? [] }));
}

describe("readTerminanfrageSummary", () => {
  beforeEach(() => {
    vi.mocked(readAvailability).mockResolvedValue({ minDurationMinutes: 60, slots: [] });
  });

  it("reads only the user's own published Terminanfrage", async () => {
    const { db, queries } = database({});

    expect(await readTerminanfrageSummary(db, "u-judge", "a1")).toBeUndefined();
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toContain('"appointment"."user_id" = $2');
    expect(queries[0]!.sql).toContain('"appointment"."status" != $3');
    expect(queries[0]!.parameters).toEqual(["a1", "u-judge", "draft"]);
  });

  it("puts the guests the judge listed first, each with messages, answer and Abwesenheiten", async () => {
    const { db } = database({
      appointment: [appointmentRow],
      participant: participants,
      participant_invitation: [
        {
          participant_id: "p2",
          channel: "erv",
          status: "failed",
          failure: "bounced",
          created_at: new Date("2026-09-28T13:06:00Z"),
        },
        {
          participant_id: "p1",
          channel: "email",
          status: "sent",
          failure: null,
          created_at: new Date("2026-09-28T13:05:00Z"),
        },
      ],
      participant_reminder: [
        {
          participant_id: "p1",
          channel: "email",
          status: "sent",
          failure: null,
          created_at: new Date("2026-09-27T04:00:00Z"),
        },
      ],
      participant_response: [
        { participant_id: "p2", answered_at: new Date("2026-10-02T15:40:00Z") },
      ],
      absence: [
        { participant_id: "u1", start_day: "2026-12-21", end_day: "2027-01-08" },
        { participant_id: "u1", start_day: "2026-11-02", end_day: "2026-11-02" },
      ],
    });

    const summary = await readTerminanfrageSummary(db, "u-judge", "a1");

    expect(summary).toMatchObject({
      aktenzeichen: "574 C 7/26",
      court: null,
      judge: "Judge A",
      status: "open",
      minDurationMinutes: 60,
      confirmed: null,
    });
    expect(summary!.responseDeadline!.toString()).toBe("2026-10-12");
    expect(summary!.guests.map(({ id }) => id)).toEqual(["p1", "p2", "u1"]);

    const [personA, personB, guestC] = summary!.guests;
    // Invitations and reminders together, oldest first.
    expect(personA!.messages.map(({ kind }) => kind)).toEqual(["reminder", "invitation"]);
    expect(personA!.answeredAt).toBeNull();
    expect(personB).toMatchObject({ safeId: "DE.X", viaGeneralLink: false });
    expect(personB!.answeredAt!.toString()).toBe("2026-10-02T15:40:00Z");
    expect(personB!.messages).toMatchObject([
      { channel: "erv", status: "failed", failure: "bounced" },
    ]);
    expect(guestC).toMatchObject({ viaGeneralLink: true, messages: [] });
    // Created by the answer, so it answered then, even without a response of its own.
    expect(guestC!.answeredAt!.toString()).toBe("2026-10-06T18:22:00Z");
    expect(guestC!.absences.map(({ start }) => start.toString())).toEqual([
      "2026-11-02",
      "2026-12-21",
    ]);
    expect(readAvailability).toHaveBeenCalledWith(db, "a1");
  });

  it("reads the Termin of a confirmed Terminanfrage and no guests without participants", async () => {
    const { db, queries } = database({
      appointment: [
        {
          ...appointmentRow,
          status: "confirmed",
          confirmed_start_time: new Date("2026-10-27T09:00:00Z"),
          confirmed_end_time: new Date("2026-10-27T10:30:00Z"),
        },
      ],
    });

    const summary = await readTerminanfrageSummary(db, "u-judge", "a1");

    expect(summary!.confirmed!.start.toString()).toBe("2026-10-27T09:00:00Z");
    expect(summary!.guests).toEqual([]);
    // Without participants there is nothing more to ask.
    expect(queries.map(tableOf)).toEqual(["appointment", "participant"]);
  });
});

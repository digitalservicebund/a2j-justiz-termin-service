// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb, type SentQuery } from "~tests/fake-db";

import {
  claimDeadlineNotice,
  claimReminders,
  listDeadlineNoticesDue,
  listGuestsToRemind,
  listRemindersDue,
  recordReminder,
  settleErvReminder,
} from "./response-deadline.server.ts";

const day = (value: string) => Temporal.PlainDate.from(value);

const claimedRow = {
  id: "a1",
  user_id: "u1",
  aktenzeichen: "574 C 7/26",
  court_code: "Court X",
  response_deadline: "2026-11-30",
};

describe("listRemindersDue", () => {
  it("lists the open Terminanfragen whose deadline is today and whose reminders are not sent", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "a1" }, { id: "a2" }] }));

    expect(await listRemindersDue(db, day("2026-11-30"))).toEqual(["a1", "a2"]);

    expect(queries).toHaveLength(1);
    const { sql, parameters } = queries[0]!;
    expect(sql).toContain('"status" = $1');
    expect(sql).toContain('"response_deadline" = $2');
    expect(sql).toContain('"reminder_sent_at" is null');
    expect(parameters).toEqual(["open", "2026-11-30"]);
  });
});

describe("listDeadlineNoticesDue", () => {
  it("lists the open Terminanfragen whose deadline is before today and whose judge was not told", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "a1" }] }));

    expect(await listDeadlineNoticesDue(db, day("2026-11-30"))).toEqual(["a1"]);

    const { sql, parameters } = queries[0]!;
    expect(sql).toContain('"status" = $1');
    expect(sql).toContain('"response_deadline" < $2');
    expect(sql).toContain('"deadline_notified_at" is null');
    expect(parameters).toEqual(["open", "2026-11-30"]);
  });
});

describe("claimReminders", () => {
  it("claims the reminders of an open Terminanfrage with the deadline today, once", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [claimedRow] }));

    expect(await claimReminders(db, "a1", day("2026-11-30"))).toEqual({
      id: "a1",
      userId: "u1",
      aktenzeichen: "574 C 7/26",
      courtCode: "Court X",
      responseDeadline: day("2026-11-30"),
    });

    const { sql, parameters } = queries[0]!;
    expect(sql).toMatch(/^update "appointment" set "reminder_sent_at" = NOW\(\)/);
    expect(sql).toContain('"id" = $1');
    expect(sql).toContain('"status" = $2');
    expect(sql).toContain('"response_deadline" = $3');
    expect(sql).toContain('"reminder_sent_at" is null');
    expect(parameters).toEqual(["a1", "open", "2026-11-30"]);
  });

  it("returns undefined when another run claimed it or the conditions no longer hold", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await claimReminders(db, "a1", day("2026-11-30"))).toBeUndefined();
  });
});

// The database as claimDeadlineNotice finds it: the claimed row, the count of guests who have not
// answered, then the judge.
function database(judge: Record<string, unknown>, waitingFor = "2") {
  return fakeDb(({ sql }: SentQuery) => {
    if (sql.startsWith('update "appointment"')) return { rows: [claimedRow] };
    if (sql.includes('from "participant"')) return { rows: [{ waiting_for: waitingFor }] };
    return { rows: [judge] };
  });
}

describe("claimDeadlineNotice", () => {
  it("claims the notice of an open Terminanfrage whose deadline is over, once", async () => {
    const { db, queries } = database({
      email: "judge.b@example.com",
      notify_on_finished: true,
      notify_on_each_answer: false,
      notify_on_deadline_reached: true,
    });

    await claimDeadlineNotice(db, "a1", day("2026-12-01"));

    const update = queries.find(({ sql }) => sql.startsWith('update "appointment"'))!;
    expect(update.sql).toContain('set "deadline_notified_at" = NOW()');
    expect(update.sql).toContain('"id" = $1');
    expect(update.sql).toContain('"status" = $2');
    expect(update.sql).toContain('"response_deadline" < $3');
    expect(update.sql).toContain('"deadline_notified_at" is null');
    expect(update.parameters).toEqual(["a1", "open", "2026-12-01"]);
  });

  it("returns the judge's address, their setting and what is claimed", async () => {
    const { db } = database({
      email: "judge.b@example.com",
      notify_on_finished: true,
      notify_on_each_answer: false,
      notify_on_deadline_reached: true,
    });

    expect(await claimDeadlineNotice(db, "a1", day("2026-12-01"))).toEqual({
      id: "a1",
      userId: "u1",
      aktenzeichen: "574 C 7/26",
      courtCode: "Court X",
      responseDeadline: day("2026-11-30"),
      judgeEmail: "judge.b@example.com",
      notifyOnDeadlineReached: true,
      waitingFor: 2,
    });
  });

  it("reads the setting that is off", async () => {
    const { db } = database({
      email: "judge.b@example.com",
      notify_on_finished: true,
      notify_on_each_answer: true,
      notify_on_deadline_reached: false,
    });

    expect(await claimDeadlineNotice(db, "a1", day("2026-12-01"))).toMatchObject({
      notifyOnDeadlineReached: false,
    });
  });

  it("applies the default settings when the judge has no richter row", async () => {
    const { db } = database({
      email: "judge.b@example.com",
      notify_on_finished: null,
      notify_on_each_answer: null,
      notify_on_deadline_reached: null,
    });

    const notice = await claimDeadlineNotice(db, "a1", day("2026-12-01"));

    expect(notice).toMatchObject({
      judgeEmail: "judge.b@example.com",
      notifyOnDeadlineReached: true,
    });
  });

  it("counts the listed guests of the Terminanfrage who have not answered, at the claim", async () => {
    const { db, queries } = database(
      {
        email: "judge.b@example.com",
        notify_on_finished: true,
        notify_on_each_answer: false,
        notify_on_deadline_reached: true,
      },
      "0",
    );

    expect(await claimDeadlineNotice(db, "a1", day("2026-12-01"))).toMatchObject({ waitingFor: 0 });

    const count = queries.find(({ sql }) => sql.includes('from "participant"'))!;
    expect(count.sql).toContain('"participant"."appointment_id" = $1');
    expect(count.sql).toContain('"participant"."type" = $2');
    expect(count.sql).toContain('not exists (select "participant_response"."id"');
    expect(count.parameters).toEqual(["a1", "individual"]);
  });

  it("returns undefined, and reads no judge, when it is not claimed", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [] }));

    expect(await claimDeadlineNotice(db, "a1", day("2026-12-01"))).toBeUndefined();

    expect(queries.filter(({ sql }) => sql.includes('from "user"'))).toEqual([]);
  });
});

describe("listGuestsToRemind", () => {
  const guestRow = {
    id: "p1",
    name: "Guest C",
    email: "guest.c@example.com",
    safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
    token: "tok-p1",
    answered: false,
  };
  const at = new Date("2026-11-25T10:00:00Z");

  it("reads the guests with a personal link of the Terminanfrage, in the order they were added", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [] }));

    await listGuestsToRemind(db, "a1");

    const { sql, parameters } = queries[0]!;
    expect(sql).toContain('"participant"."appointment_id" = $1');
    expect(sql).toContain('"participant"."type" = $2');
    expect(sql).toContain('"participant"."token" is not null');
    expect(sql).toMatch(/order by "participant"."created_at", "participant"."id"/);
    expect(parameters).toEqual(["a1", "individual"]);
  });

  it("returns no guests without asking for invitations", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [] }));

    expect(await listGuestsToRemind(db, "a1")).toEqual([]);

    expect(queries).toHaveLength(1);
  });

  it("maps the answer and the invitations of each guest", async () => {
    const { db, queries } = fakeDb(({ sql }) =>
      sql.includes('from "participant_invitation"')
        ? {
            rows: [
              { participant_id: "p1", channel: "email", status: "sent", created_at: at },
              { participant_id: "p1", channel: "erv", status: "pending", created_at: at },
              { participant_id: "p2", channel: "email", status: "failed", created_at: at },
            ],
          }
        : {
            rows: [
              guestRow,
              { ...guestRow, id: "p2", token: "tok-p2", name: null, answered: true },
            ],
          },
    );

    const guests = await listGuestsToRemind(db, "a1");

    expect(guests).toEqual([
      {
        id: "p1",
        name: "Guest C",
        email: "guest.c@example.com",
        safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
        token: "tok-p1",
        answered: false,
        invitations: [
          { channel: "email", status: "sent", at: Temporal.Instant.from("2026-11-25T10:00:00Z") },
          { channel: "erv", status: "pending", at: Temporal.Instant.from("2026-11-25T10:00:00Z") },
        ],
      },
      expect.objectContaining({
        id: "p2",
        name: null,
        answered: true,
        invitations: [
          { channel: "email", status: "failed", at: Temporal.Instant.from("2026-11-25T10:00:00Z") },
        ],
      }),
    ]);
    expect(queries[1]!.parameters).toEqual(["p1", "p2"]);
  });

  it("gives a guest without invitations an empty list", async () => {
    const { db } = fakeDb(({ sql }) =>
      sql.includes('from "participant_invitation"') ? { rows: [] } : { rows: [guestRow] },
    );

    expect(await listGuestsToRemind(db, "a1")).toEqual([
      expect.objectContaining({ id: "p1", invitations: [] }),
    ]);
  });

  it("drops a guest without a token", async () => {
    const { db } = fakeDb(({ sql }) =>
      sql.includes('from "participant_invitation"')
        ? { rows: [] }
        : {
            rows: [
              { ...guestRow, token: null },
              { ...guestRow, id: "p2", token: "tok-p2" },
            ],
          },
    );

    expect((await listGuestsToRemind(db, "a1")).map(({ id }) => id)).toEqual(["p2"]);
  });
});

describe("recordReminder", () => {
  it("records an e-mail that went out as sent, with the id of its Message-ID", async () => {
    const { db, queries } = fakeDb();

    await recordReminder(db, "p1", { channel: "email", sent: true, messageId: "m1" });

    const { sql, parameters } = queries[0]!;
    expect(sql).toMatch(/^insert into "participant_reminder"/);
    expect(parameters).toEqual(["p1", "email", "sent", "m1", null]);
  });

  it("records an e-mail that did not go out as failed", async () => {
    const { db, queries } = fakeDb();

    await recordReminder(db, "p1", { channel: "email", sent: false, messageId: "m1" });

    expect(queries[0]!.parameters).toEqual(["p1", "email", "failed", "m1", "not sent"]);
  });

  it("records an ERV reminder as pending with its correlation ID", async () => {
    const { db, queries } = fakeDb();

    await recordReminder(db, "p1", { channel: "erv", correlationId: "c1" });

    expect(queries[0]!.parameters).toEqual(["p1", "erv", "pending", "c1", null]);
  });
});

describe("settleErvReminder", () => {
  it("settles only the pending ERV reminder with the correlation ID", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "r1" }] }));

    expect(await settleErvReminder(db, "c1", { status: "sent" })).toBe(true);

    const { sql, parameters } = queries[0]!;
    expect(sql).toMatch(/^update "participant_reminder" set/);
    expect(sql).toContain('"correlation_id" = $3');
    expect(sql).toContain('"channel" = $4');
    expect(sql).toContain('"status" = $5');
    expect(parameters).toEqual(["sent", null, "c1", "erv", "pending"]);
  });

  it("records why a reminder failed", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "r1" }] }));

    await settleErvReminder(db, "c1", { status: "failed", failure: "not handed over" });

    expect(queries[0]!.parameters.slice(0, 2)).toEqual(["failed", "not handed over"]);
  });

  it("returns false when no pending ERV reminder matches", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await settleErvReminder(db, "c1", { status: "sent" })).toBe(false);
  });
});

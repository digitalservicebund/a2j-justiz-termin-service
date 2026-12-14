// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { claimDueDeadlineNotices, claimDueReminders } from "./deadline.server.ts";

describe("claimDueReminders", () => {
  it("claims the open Terminanfragen of the day with someone waiting, then reads their guests", async () => {
    const { db, queries } = fakeDb(({ sql }) =>
      sql.startsWith("update")
        ? { rows: [{ id: "a1", aktenzeichen: "574 C 1/26", court_code: "B2402" }] }
        : {
            rows: [
              { id: "p1", appointment_id: "a1", email: "guest.a@example.com", token: "t1" },
              { id: "p2", appointment_id: "a1", email: "guest.b@example.com", token: "t2" },
            ],
          },
    );

    expect(await claimDueReminders(db, "2026-12-14")).toEqual([
      {
        appointmentId: "a1",
        aktenzeichen: "574 C 1/26",
        courtCode: "B2402",
        responseDeadline: "2026-12-14",
        guests: [
          { participantId: "p1", email: "guest.a@example.com", token: "t1" },
          { participantId: "p2", email: "guest.b@example.com", token: "t2" },
        ],
      },
    ]);
    const [claim, guests] = queries;
    expect(claim!.sql).toMatch(/^update "appointment" set "reminder_sent_at" = \$1/);
    expect(claim!.sql).toContain('"reminder_sent_at" is null');
    expect(claim!.sql).toContain('"status" = $2');
    expect(claim!.sql).toContain('"response_deadline" = $3');
    expect(claim!.sql).toContain('not exists (select "participant_response"."id"');
    expect(claim!.parameters.slice(1, 3)).toEqual(["open", "2026-12-14"]);
    expect(guests!.sql).toContain('"email" is not null');
    expect(guests!.sql).toContain('"token" is not null');
    expect(guests!.sql).toContain('not exists (select "participant_response"."id"');
  });

  it("reads no guests when nothing is due", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [] }));

    expect(await claimDueReminders(db, "2026-12-14")).toEqual([]);
    expect(queries).toHaveLength(1);
  });
});

describe("claimDueDeadlineNotices", () => {
  it("claims the Terminanfragen of the day whose judge wants the mail, with the judge's address", async () => {
    const { db, queries } = fakeDb(({ sql }) =>
      sql.startsWith("update")
        ? {
            rows: [
              { id: "a1", user_id: "u1", aktenzeichen: "574 C 1/26", court_code: null },
              { id: "a2", user_id: "u2", aktenzeichen: "574 C 2/26", court_code: null },
            ],
          }
        : { rows: [{ id: "u1", email: "judge.a@example.com" }] },
    );

    // The judge of a2 is gone, so nobody gets that mail.
    expect(await claimDueDeadlineNotices(db, "2026-12-13")).toEqual([
      {
        appointmentId: "a1",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: "2026-12-13",
        judgeEmail: "judge.a@example.com",
      },
    ]);
    const [claim] = queries;
    expect(claim!.sql).toMatch(/^update "appointment" set "deadline_notified_at" = \$1/);
    expect(claim!.sql).toContain('"deadline_notified_at" is null');
    expect(claim!.sql).toContain('"richter"."notify_on_deadline_reached" = $');
    expect(claim!.parameters).toContain(false);
  });

  it("reads no judges when nothing is due", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [] }));

    expect(await claimDueDeadlineNotices(db, "2026-12-13")).toEqual([]);
    expect(queries).toHaveLength(1);
  });
});

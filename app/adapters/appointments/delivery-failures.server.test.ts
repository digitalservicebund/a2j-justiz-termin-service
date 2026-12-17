import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import {
  claimFailures,
  listUnhandledFailures,
  readFailureReport,
  releaseFailures,
} from "./delivery-failures.server.ts";

describe("listUnhandledFailures", () => {
  it("finds the Terminanfragen with an unhandled failure or an ERV message pending too long", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ appointment_id: "a1" }] }));
    const pendingBefore = Temporal.Instant.from("2026-12-16T04:55:00Z");

    expect(await listUnhandledFailures(db, pendingBefore)).toEqual(["a1"]);

    const [query] = queries;
    for (const table of ["participant_invitation", "participant_reminder"]) {
      expect(query!.sql).toContain(`"${table}"."judge_notified_at" is null`);
      expect(query!.sql).toMatch(
        new RegExp(
          `\\("${table}"\\."status" = \\$\\d or \\("${table}"\\."status" = \\$\\d and "${table}"\\."created_at" < \\$\\d\\)\\)`,
        ),
      );
    }
    expect(query!.parameters).toEqual([
      "failed",
      "pending",
      new Date("2026-12-16T04:55:00Z"),
      "failed",
      "pending",
      new Date("2026-12-16T04:55:00Z"),
    ]);
  });
});

describe("readFailureReport", () => {
  it("reads the Terminanfrage, its judge, the guests and all their messages", async () => {
    const { db } = fakeDb(({ sql }) => {
      if (sql.includes('from "appointment"')) {
        return {
          rows: [
            {
              id: "a1",
              status: "open",
              aktenzeichen: "574 C 7/26",
              courtCode: null,
              judgeEmail: "judge.b@example.com",
            },
          ],
        };
      }
      if (sql.includes('from "participant_invitation"')) {
        return {
          rows: [
            {
              id: "i1",
              participant_id: "p1",
              channel: "email",
              status: "failed",
              created_at: new Date("2026-12-10T10:00:00Z"),
              judge_notified_at: null,
            },
          ],
        };
      }
      if (sql.includes('from "participant_reminder"')) {
        return {
          rows: [
            {
              id: "r1",
              participant_id: "p1",
              channel: "erv",
              status: "sent",
              created_at: new Date("2026-12-15T05:00:00Z"),
              judge_notified_at: new Date("2026-12-15T05:00:00Z"),
            },
          ],
        };
      }
      return {
        rows: [
          {
            id: "p1",
            name: "Person A",
            email: "person.a@example.com",
            safeId: null,
            answered: false,
          },
          { id: "p2", name: "Person B", email: null, safeId: "DE.Example.2", answered: true },
        ],
      };
    });

    expect(await readFailureReport(db, "a1")).toEqual({
      id: "a1",
      status: "open",
      aktenzeichen: "574 C 7/26",
      courtCode: null,
      judgeEmail: "judge.b@example.com",
      guests: [
        {
          id: "p1",
          name: "Person A",
          email: "person.a@example.com",
          safeId: null,
          answered: false,
          messages: [
            {
              kind: "invitation",
              id: "i1",
              channel: "email",
              status: "failed",
              at: Temporal.Instant.from("2026-12-10T10:00:00Z"),
              handled: false,
            },
            {
              kind: "reminder",
              id: "r1",
              channel: "erv",
              status: "sent",
              at: Temporal.Instant.from("2026-12-15T05:00:00Z"),
              handled: true,
            },
          ],
        },
        {
          id: "p2",
          name: "Person B",
          email: null,
          safeId: "DE.Example.2",
          answered: true,
          messages: [],
        },
      ],
    });
  });

  it("returns undefined for a Terminanfrage that is gone", async () => {
    const { db, queries } = fakeDb();

    expect(await readFailureReport(db, "a1")).toBeUndefined();
    expect(queries).toHaveLength(1);
  });
});

describe("claimFailures", () => {
  it("marks the unhandled ones of each table and returns what it marked", async () => {
    const { db, queries } = fakeDb(({ sql }) => ({
      rows: sql.startsWith('update "participant_invitation"') ? [{ id: "i1" }] : [],
    }));

    expect(
      await claimFailures(db, [
        { kind: "invitation", id: "i1" },
        { kind: "invitation", id: "i2" },
        { kind: "reminder", id: "r1" },
      ]),
    ).toEqual([{ kind: "invitation", id: "i1" }]);

    expect(queries.map(({ sql }) => sql)).toEqual([
      'update "participant_invitation" set "judge_notified_at" = NOW() where "id" in ($1, $2) and "judge_notified_at" is null returning "id"',
      'update "participant_reminder" set "judge_notified_at" = NOW() where "id" in ($1) and "judge_notified_at" is null returning "id"',
    ]);
    expect(queries.map(({ parameters }) => parameters)).toEqual([["i1", "i2"], ["r1"]]);
  });

  it("sends nothing for nothing", async () => {
    const { db, queries } = fakeDb();

    expect(await claimFailures(db, [])).toEqual([]);
    expect(queries).toEqual([]);
  });
});

describe("releaseFailures", () => {
  it("unmarks the claimed ones", async () => {
    const { db, queries } = fakeDb();

    await releaseFailures(db, [{ kind: "reminder", id: "r1" }]);

    expect(queries).toEqual([
      {
        sql: 'update "participant_reminder" set "judge_notified_at" = $1 where "id" in ($2)',
        parameters: [null, "r1"],
      },
    ]);
  });
});

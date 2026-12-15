import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { markEmailBounced } from "./bounces.server.ts";

describe("markEmailBounced", () => {
  it("marks the e-mail invitation with this id as failed and names its Terminanfrage", async () => {
    const { db, queries } = fakeDb(({ sql }) =>
      sql.startsWith('update "participant_invitation"')
        ? { rows: [{ id: "i1", participant_id: "p1" }] }
        : { rows: [{ appointment_id: "a1" }] },
    );

    expect(await markEmailBounced(db, "m1")).toEqual({
      kind: "invitation",
      id: "i1",
      participantId: "p1",
      appointmentId: "a1",
    });

    expect(queries).toHaveLength(2);
    const [update, select] = queries;
    expect(update!.sql).toBe(
      'update "participant_invitation" set "status" = $1, "failure" = $2 where "correlation_id" = $3 and "channel" = $4 and "status" = $5 returning "id", "participant_id"',
    );
    expect(update!.parameters).toEqual(["failed", "bounced", "m1", "email", "sent"]);
    expect(select!.sql).toContain('from "participant"');
    expect(select!.parameters).toEqual(["p1"]);
  });

  it("marks the e-mail reminder when no invitation has the id", async () => {
    const { db, queries } = fakeDb(({ sql }) => {
      if (sql.startsWith('update "participant_reminder"')) {
        return { rows: [{ id: "r1", participant_id: "p2" }] };
      }
      if (sql.startsWith("select")) return { rows: [{ appointment_id: "a2" }] };
      return { rows: [] };
    });

    expect(await markEmailBounced(db, "m2")).toEqual({
      kind: "reminder",
      id: "r1",
      participantId: "p2",
      appointmentId: "a2",
    });

    expect(queries.map(({ sql }) => sql.split(" set ")[0])).toEqual([
      'update "participant_invitation"',
      'update "participant_reminder"',
      expect.stringMatching(/^select/),
    ]);
    expect(queries[1]!.parameters).toEqual(["failed", "bounced", "m2", "email", "sent"]);
  });

  it("finds nothing for an id of no invitation or reminder, or one marked before", async () => {
    const { db, queries } = fakeDb();

    expect(await markEmailBounced(db, "m3")).toBeUndefined();

    expect(queries).toHaveLength(2);
  });
});

// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { findAppointmentParticipant } from "./participants.server.ts";

describe("findAppointmentParticipant", () => {
  it("reads a person of the user's own appointment only", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [
        {
          id: "p1",
          email: "person.a@example.com",
          safeId: null,
          name: "Person A",
          type: "individual",
        },
      ],
    }));

    expect(await findAppointmentParticipant(db, "u1", "a1", "p1")).toEqual({
      id: "p1",
      email: "person.a@example.com",
      safeId: null,
      name: "Person A",
      viaGeneralLink: false,
    });
    expect(queries[0]!.sql).toMatch(
      /where "participant"\."id" = \$1 and "appointment"\."id" = \$2 and "appointment"\."user_id" = \$3$/,
    );
    expect(queries[0]!.parameters).toEqual(["p1", "a1", "u1"]);
  });

  it("knows a person who answered behind the general link", async () => {
    const { db } = fakeDb(() => ({
      rows: [{ id: "u1", email: null, safeId: null, name: "Person D", type: "universal" }],
    }));

    expect(await findAppointmentParticipant(db, "u1", "a1", "u1")).toMatchObject({
      viaGeneralLink: true,
    });
  });

  it("finds nobody for another user's appointment or an unknown person", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await findAppointmentParticipant(db, "u2", "a1", "p1")).toBeUndefined();
  });
});

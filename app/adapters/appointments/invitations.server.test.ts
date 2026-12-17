import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { recordInvitation, settleErvInvitation } from "./invitations.server.ts";

vi.mock("../../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

// The judge sees a failure while sending at once, so it counts as handled for the daily job's
// notice (see delivery-failure.ts). Failures found later do not.
describe("recordInvitation", () => {
  it("marks an e-mail that failed as shown to the judge", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "i1" }] }));

    await recordInvitation(db, "u1", "a1", "p1", {
      channel: "email",
      sent: false,
      messageId: "m1",
    });

    const [insert] = queries;
    expect(insert!.sql).toContain('"judge_notified_at"');
    expect(insert!.sql).toContain('NOW() as "judge_notified_at"');
  });

  it("leaves an e-mail that went out and a pending ERV invitation unhandled", async () => {
    for (const invitation of [
      { channel: "email", sent: true, messageId: "m1" },
      { channel: "erv", correlationId: "c1" },
    ] as const) {
      const { db, queries } = fakeDb(() => ({ rows: [{ id: "i1" }] }));

      await recordInvitation(db, "u1", "a1", "p1", invitation);

      expect(queries[0]!.sql).toContain('NULL as "judge_notified_at"');
    }
  });
});

describe("settleErvInvitation", () => {
  it("marks a failure the judge was shown as handled", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "i1" }] }));

    await settleErvInvitation(
      db,
      "c1",
      { status: "failed", failure: "not handed over" },
      { shown: true },
    );

    expect(queries[0]!.sql).toContain('"judge_notified_at" = NOW()');
  });

  it("leaves a reply of the ERV for the daily job to tell", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ id: "i1" }] }));

    await settleErvInvitation(db, "c1", { status: "failed", failure: "receiver-unknown" });

    expect(queries[0]!.sql).not.toContain("judge_notified_at");
  });
});

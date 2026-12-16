// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import {
  claimFailures,
  listUnhandledFailures,
  readFailureReport,
  releaseFailures,
  type FailureReport,
} from "../adapters/appointments/delivery-failures.server.ts";
import type { MessageRef, SentMessage } from "../core/domain/delivery-failure.ts";
import { sendDeliveryFailedEmail } from "../lib/email/send-delivery-failed-email.ts";
import { log, logAudit } from "../lib/infra/logging.ts";
import type { DailyContext } from "./daily.ts";
import { deliveryFailuresTask } from "./delivery-failures.ts";

vi.mock("../adapters/appointments/delivery-failures.server.ts");
vi.mock("../lib/email/send-delivery-failed-email.ts", () => ({ sendDeliveryFailedEmail: vi.fn() }));
vi.mock("../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

// 06:00 on 2026-12-16 in Berlin.
const now = Temporal.Instant.from("2026-12-16T05:00:00Z");
const db = {} as DailyContext["db"];
const context: DailyContext = { db, now, ervClient: vi.fn() };

const failed = (overrides: Partial<SentMessage> = {}): SentMessage => ({
  kind: "invitation",
  id: "i1",
  channel: "email",
  status: "failed",
  at: Temporal.Instant.from("2026-12-10T10:00:00Z"),
  handled: false,
  ...overrides,
});

const report = (overrides: Partial<FailureReport> = {}): FailureReport => ({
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
      messages: [failed()],
    },
  ],
  ...overrides,
});

describe("deliveryFailuresTask", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listUnhandledFailures).mockResolvedValue(["a1"]);
    vi.mocked(readFailureReport).mockResolvedValue(report());
    vi.mocked(claimFailures).mockImplementation(async (_db, messages) => [...messages]);
    vi.mocked(sendDeliveryFailedEmail).mockResolvedValue(true);
  });

  it("looks for ERV messages pending longer than the ERV may take to reply", async () => {
    await deliveryFailuresTask.run(context);

    expect(listUnhandledFailures).toHaveBeenCalledWith(
      db,
      Temporal.Instant.from("2026-12-16T04:55:00Z"),
    );
  });

  it("claims the failures, then tells the judge about them in one mail", async () => {
    expect(await deliveryFailuresTask.run(context)).toEqual({ failures: 0 });

    expect(claimFailures).toHaveBeenCalledWith(db, [{ kind: "invitation", id: "i1" }]);
    expect(sendDeliveryFailedEmail).toHaveBeenCalledExactlyOnceWith({
      to: "judge.b@example.com",
      appointmentId: "a1",
      aktenzeichen: "574 C 7/26",
      court: null,
      undelivered: [{ guestId: "p1", guest: "Person A", kind: "invitation", channel: "email" }],
    });
    expect(vi.mocked(claimFailures).mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(sendDeliveryFailedEmail).mock.invocationCallOrder[0]!,
    );
    expect(releaseFailures).not.toHaveBeenCalled();
  });

  it("names the court", async () => {
    vi.mocked(readFailureReport).mockResolvedValue(report({ courtCode: "B2402" }));

    await deliveryFailuresTask.run(context);

    expect(sendDeliveryFailedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ court: "Amtsgericht Biberach an der Riß" }),
    );
  });

  it("does not tell what another run claimed", async () => {
    vi.mocked(claimFailures).mockResolvedValue([]);

    expect(await deliveryFailuresTask.run(context)).toEqual({ failures: 0 });

    expect(sendDeliveryFailedEmail).not.toHaveBeenCalled();
  });

  it("handles the failures of a closed Terminanfrage without a mail", async () => {
    vi.mocked(readFailureReport).mockResolvedValue(report({ status: "confirmed" }));

    expect(await deliveryFailuresTask.run(context)).toEqual({ failures: 0 });

    expect(claimFailures).toHaveBeenCalledWith(db, [{ kind: "invitation", id: "i1" }]);
    expect(sendDeliveryFailedEmail).not.toHaveBeenCalled();
  });

  it("gives the claim back when the mail does not go out, and counts the failure", async () => {
    vi.mocked(sendDeliveryFailedEmail).mockResolvedValue(false);

    expect(await deliveryFailuresTask.run(context)).toEqual({ failures: 1 });

    const claimed: MessageRef[] = [{ kind: "invitation", id: "i1" }];
    expect(releaseFailures).toHaveBeenCalledWith(db, claimed);
  });

  it("goes on with the next Terminanfrage when one fails, and logs ids only", async () => {
    vi.mocked(listUnhandledFailures).mockResolvedValue(["a1", "a2"]);
    const error = new Error("database gone");
    vi.mocked(readFailureReport)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(report({ id: "a2" }));

    expect(await deliveryFailuresTask.run(context)).toEqual({ failures: 1 });

    expect(log.error).toHaveBeenCalledWith(
      { err: error, appointmentId: "a1" },
      "Delivery failures not handled",
    );
    expect(sendDeliveryFailedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ appointmentId: "a2" }),
    );
    expect(log.info).toHaveBeenCalledWith({ told: 1, failed: 1 }, "Delivery failures handled");
    expect(allLogged(log, logAudit)).not.toContain("Person A");
  });

  it("skips a Terminanfrage that is gone", async () => {
    vi.mocked(readFailureReport).mockResolvedValue(undefined);

    expect(await deliveryFailuresTask.run(context)).toEqual({ failures: 0 });

    expect(claimFailures).not.toHaveBeenCalled();
  });
});

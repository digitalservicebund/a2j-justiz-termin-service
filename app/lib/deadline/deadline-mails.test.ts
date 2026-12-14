// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  claimDueDeadlineNotices,
  claimDueReminders,
} from "../../adapters/appointments/deadline.server.ts";
import {
  sendDeadlineReachedEmail,
  sendDeadlineReminderEmail,
} from "../email/send-deadline-emails.ts";
import { log } from "../infra/logging.ts";
import { sendDueDeadlineMails } from "./deadline-mails.ts";

vi.mock("../../adapters/appointments/deadline.server.ts", () => ({
  claimDueReminders: vi.fn(),
  claimDueDeadlineNotices: vi.fn(),
}));
vi.mock("../email/send-deadline-emails.ts", () => ({
  sendDeadlineReminderEmail: vi.fn(),
  sendDeadlineReachedEmail: vi.fn(),
}));
vi.mock("../../database/database.ts", () => ({ getDb: () => "db" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const termin = { aktenzeichen: "574 C 1/26", courtCode: null };
const guestA = { participantId: "p1", email: "guest.a@example.com", token: "t1" };
const guestB = { participantId: "p2", email: "guest.b@example.com", token: "t2" };

// 09:00 Berlin time on Monday, 14 December 2026.
const morning = new Date("2026-12-14T08:00:00Z");

describe("sendDueDeadlineMails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(claimDueReminders).mockResolvedValue([]);
    vi.mocked(claimDueDeadlineNotices).mockResolvedValue([]);
    vi.mocked(sendDeadlineReminderEmail).mockResolvedValue(true);
    vi.mocked(sendDeadlineReachedEmail).mockResolvedValue(true);
  });

  it("does nothing before 01:00 Berlin time", async () => {
    // 00:30 Berlin time.
    await sendDueDeadlineMails(new Date("2026-12-13T23:30:00Z"));

    expect(claimDueReminders).not.toHaveBeenCalled();
    expect(claimDueDeadlineNotices).not.toHaveBeenCalled();
  });

  it("reminds every waiting guest of today's deadline and logs how it went", async () => {
    const reminder = {
      ...termin,
      appointmentId: "a1",
      responseDeadline: "2026-12-14",
      guests: [guestA, guestB],
    };
    vi.mocked(claimDueReminders).mockResolvedValue([reminder]);
    vi.mocked(sendDeadlineReminderEmail).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await sendDueDeadlineMails(morning);

    expect(claimDueReminders).toHaveBeenCalledWith("db", "2026-12-14");
    expect(sendDeadlineReminderEmail).toHaveBeenCalledWith(reminder, guestA);
    expect(sendDeadlineReminderEmail).toHaveBeenCalledWith(reminder, guestB);
    expect(log.info).toHaveBeenCalledWith(
      { appointmentId: "a1", sent: 1, failed: 1 },
      "deadline reminders sent",
    );
  });

  it("tells the judge about yesterday's deadline", async () => {
    const notice = {
      ...termin,
      appointmentId: "a2",
      responseDeadline: "2026-12-13",
      judgeEmail: "judge.a@example.com",
    };
    vi.mocked(claimDueDeadlineNotices).mockResolvedValue([notice]);

    await sendDueDeadlineMails(morning);

    expect(claimDueDeadlineNotices).toHaveBeenCalledWith("db", "2026-12-13");
    expect(sendDeadlineReachedEmail).toHaveBeenCalledWith(notice);
    expect(log.info).toHaveBeenCalledWith(
      { appointmentId: "a2", sent: true },
      "deadline-reached email sent",
    );
  });

  it("logs a failure of the database instead of throwing", async () => {
    vi.mocked(claimDueReminders).mockRejectedValue(new Error("connection lost"));

    await expect(sendDueDeadlineMails(morning)).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledWith({ err: expect.any(Error) }, "deadline mails failed");
  });
});

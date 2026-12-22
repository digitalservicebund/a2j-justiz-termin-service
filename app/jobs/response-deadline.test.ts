// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  claimDeadlineNotice,
  claimReminders,
  listDeadlineNoticesDue,
  listGuestsToRemind,
  listRemindersDue,
  recordReminder,
  settleErvReminder,
  type ClaimedAppointment,
  type ClaimedDeadlineNotice,
  type ReminderGuest,
} from "../adapters/appointments/response-deadline.server.ts";
import { sendDeadlineReachedEmail } from "../lib/email/send-deadline-reached-email.ts";
import { sendDeadlineReminderEmail } from "../lib/email/send-deadline-reminder-email.ts";
import { sendErvReminder } from "../lib/erv/send-erv-reminder.ts";
import { log } from "../lib/infra/logging.ts";
import type { DailyContext } from "./daily.ts";
import { responseDeadlineTask } from "./response-deadline.ts";

vi.mock("../adapters/appointments/response-deadline.server.ts");
vi.mock("../lib/email/send-deadline-reminder-email.ts", () => ({
  sendDeadlineReminderEmail: vi.fn(),
}));
vi.mock("../lib/email/send-deadline-reached-email.ts", () => ({
  sendDeadlineReachedEmail: vi.fn(),
}));
vi.mock("../lib/erv/send-erv-reminder.ts", () => ({ sendErvReminder: vi.fn() }));
vi.mock("../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const SAFE_ID = "DE.Example.00000000-0000-4000-8000-000000000001.0001";
// 06:00 on 2026-11-30 in Berlin.
const now = Temporal.Instant.from("2026-11-30T05:00:00Z");
const TODAY = Temporal.PlainDate.from("2026-11-30");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const client = { sendEgvpMessage: vi.fn(), sendEgvpExampleMessage: vi.fn(), close: vi.fn() };
const ervClient = vi.fn(async () => client);
const db = {} as DailyContext["db"];
const context: DailyContext = { db, now, ervClient };

const appointment: ClaimedAppointment = {
  id: "a1",
  userId: "u1",
  aktenzeichen: "574 C 7/26",
  courtCode: "Court X",
  responseDeadline: TODAY,
};

// Invited the week before, on both channels.
const invitedAt = Temporal.Instant.from("2026-11-25T10:00:00Z");
const guest: ReminderGuest = {
  id: "p1",
  name: "Guest C",
  email: "guest.c@example.com",
  safeId: SAFE_ID,
  token: "tok-p1",
  answered: false,
  invitations: [
    { channel: "email", status: "sent", at: invitedAt },
    { channel: "erv", status: "sent", at: invitedAt },
  ],
};
const emailOnly: ReminderGuest = {
  ...guest,
  invitations: [{ channel: "email", status: "sent", at: invitedAt }],
};
const ervOnly: ReminderGuest = {
  ...guest,
  invitations: [{ channel: "erv", status: "sent", at: invitedAt }],
};

const notice: ClaimedDeadlineNotice = {
  ...appointment,
  responseDeadline: Temporal.PlainDate.from("2026-11-29"),
  judgeEmail: "judge.b@example.com",
  notifyOnDeadlineReached: true,
  waitingFor: 1,
};

// One Terminanfrage with reminders due and its guests.
function remindersDue(guests: ReminderGuest[], due = appointment) {
  vi.mocked(listRemindersDue).mockResolvedValue([due.id]);
  vi.mocked(claimReminders).mockResolvedValue(due);
  vi.mocked(listGuestsToRemind).mockResolvedValue(guests);
}

function noticeDue(claimed: ClaimedDeadlineNotice | undefined = notice) {
  vi.mocked(listDeadlineNoticesDue).mockResolvedValue(["a1"]);
  vi.mocked(claimDeadlineNotice).mockResolvedValue(claimed);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listRemindersDue).mockResolvedValue([]);
  vi.mocked(listDeadlineNoticesDue).mockResolvedValue([]);
  vi.mocked(sendDeadlineReminderEmail).mockResolvedValue(true);
  vi.mocked(sendDeadlineReachedEmail).mockResolvedValue(true);
  vi.mocked(sendErvReminder).mockResolvedValue(true);
  vi.mocked(settleErvReminder).mockResolvedValue(true);
});

describe("responseDeadlineTask", () => {
  it("is named response-deadline", () => {
    expect(responseDeadlineTask.name).toBe("response-deadline");
  });

  it("reports no failures and sends nothing when nothing is due", async () => {
    expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

    expect(sendDeadlineReminderEmail).not.toHaveBeenCalled();
    expect(sendErvReminder).not.toHaveBeenCalled();
    expect(sendDeadlineReachedEmail).not.toHaveBeenCalled();
  });

  it("asks for what is due on the Berlin day of the run", async () => {
    await responseDeadlineTask.run(context);

    expect(listRemindersDue).toHaveBeenCalledWith(db, TODAY);
    expect(listDeadlineNoticesDue).toHaveBeenCalledWith(db, TODAY);
  });

  it("uses the Berlin day, not the UTC day, shortly after midnight", async () => {
    await responseDeadlineTask.run({
      ...context,
      now: Temporal.Instant.from("2026-11-29T23:30:00Z"),
    });

    expect(listRemindersDue).toHaveBeenCalledWith(db, TODAY);
  });

  describe("reminders", () => {
    it("claims the Terminanfrage before it reads the guests", async () => {
      remindersDue([]);

      await responseDeadlineTask.run(context);

      expect(claimReminders).toHaveBeenCalledWith(db, "a1", TODAY);
      expect(listGuestsToRemind).toHaveBeenCalledWith(db, "a1");
    });

    it("sends nothing for a Terminanfrage another run claimed", async () => {
      vi.mocked(listRemindersDue).mockResolvedValue(["a1"]);
      vi.mocked(claimReminders).mockResolvedValue(undefined);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(listGuestsToRemind).not.toHaveBeenCalled();
      expect(sendDeadlineReminderEmail).not.toHaveBeenCalled();
      expect(sendErvReminder).not.toHaveBeenCalled();
    });

    it("mails a guest who was invited by e-mail with the survey token and the ids", async () => {
      remindersDue([emailOnly]);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(sendDeadlineReminderEmail).toHaveBeenCalledExactlyOnceWith({
        to: "guest.c@example.com",
        messageId: expect.any(String),
        token: "tok-p1",
        aktenzeichen: "574 C 7/26",
        court: "Court X",
        responseDeadline: TODAY,
        appointmentId: "a1",
        participantId: "p1",
      });
      // Recorded with the id the mail was sent with, so a bounce finds the reminder.
      const { messageId } = vi.mocked(sendDeadlineReminderEmail).mock.calls[0]![0];
      expect(recordReminder).toHaveBeenCalledExactlyOnceWith(db, "p1", {
        channel: "email",
        sent: true,
        messageId,
      });
      expect(sendErvReminder).not.toHaveBeenCalled();
    });

    it("sends the court as null for a Terminanfrage without one", async () => {
      remindersDue([emailOnly], { ...appointment, courtCode: null });

      await responseDeadlineTask.run(context);

      expect(sendDeadlineReminderEmail).toHaveBeenCalledWith(
        expect.objectContaining({ court: null }),
      );
    });

    it("hands the reminder of a guest invited through the ERV over, recorded as pending first", async () => {
      remindersDue([ervOnly]);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(sendDeadlineReminderEmail).not.toHaveBeenCalled();
      expect(recordReminder).toHaveBeenCalledExactlyOnceWith(db, "p1", {
        channel: "erv",
        correlationId: expect.stringMatching(UUID),
      });
      const { correlationId } = vi.mocked(recordReminder).mock.calls[0]![2] as {
        correlationId: string;
      };
      expect(sendErvReminder).toHaveBeenCalledExactlyOnceWith(client, {
        appointmentId: "a1",
        participantId: "p1",
        safeId: SAFE_ID,
        name: "Guest C",
        aktenzeichen: "574 C 7/26",
        courtCode: "Court X",
        responseDeadline: TODAY,
        token: "tok-p1",
        correlationId,
        now,
      });
      expect(vi.mocked(recordReminder).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(sendErvReminder).mock.invocationCallOrder[0]!,
      );
      expect(settleErvReminder).not.toHaveBeenCalled();
    });

    it("reminds a guest on both channels when both reached them", async () => {
      remindersDue([guest]);

      await responseDeadlineTask.run(context);

      expect(sendDeadlineReminderEmail).toHaveBeenCalledOnce();
      expect(sendErvReminder).toHaveBeenCalledOnce();
    });

    it("reminds no guest who answered", async () => {
      remindersDue([{ ...guest, answered: true }]);

      await responseDeadlineTask.run(context);

      expect(sendDeadlineReminderEmail).not.toHaveBeenCalled();
      expect(sendErvReminder).not.toHaveBeenCalled();
      expect(recordReminder).not.toHaveBeenCalled();
    });

    it("does not ask for the ERV client when no ERV reminder is due", async () => {
      remindersDue([emailOnly]);

      await responseDeadlineTask.run(context);

      expect(ervClient).not.toHaveBeenCalled();
    });

    it("records a failed e-mail as not sent and counts it as a failure", async () => {
      remindersDue([emailOnly]);
      vi.mocked(sendDeadlineReminderEmail).mockResolvedValue(false);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 1 });

      expect(recordReminder).toHaveBeenCalledExactlyOnceWith(db, "p1", {
        channel: "email",
        sent: false,
        messageId: expect.any(String),
      });
    });

    it("settles an ERV reminder that was not handed over as failed and counts it", async () => {
      remindersDue([ervOnly]);
      vi.mocked(sendErvReminder).mockResolvedValue(false);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 1 });

      const { correlationId } = vi.mocked(recordReminder).mock.calls[0]![2] as {
        correlationId: string;
      };
      expect(settleErvReminder).toHaveBeenCalledExactlyOnceWith(db, correlationId, {
        status: "failed",
        failure: "not handed over",
      });
    });

    it("settles an ERV reminder as failed when the client cannot connect, and logs it", async () => {
      remindersDue([ervOnly]);
      const refused = new Error("ECONNREFUSED");
      ervClient.mockRejectedValueOnce(refused);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 1 });

      expect(sendErvReminder).not.toHaveBeenCalled();
      expect(settleErvReminder).toHaveBeenCalledExactlyOnceWith(db, expect.stringMatching(UUID), {
        status: "failed",
        failure: "not handed over",
      });
      expect(log.error).toHaveBeenCalledWith(
        {
          err: refused,
          appointmentId: "a1",
          participantId: "p1",
          correlationId: expect.stringMatching(UUID),
        },
        "ERV reminder not sent",
      );
    });

    it("counts every failed reminder of a Terminanfrage", async () => {
      remindersDue([guest]);
      vi.mocked(sendDeadlineReminderEmail).mockResolvedValue(false);
      vi.mocked(sendErvReminder).mockResolvedValue(false);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 2 });
    });

    it("logs how many reminders went out and how many failed", async () => {
      remindersDue([guest]);
      vi.mocked(sendDeadlineReminderEmail).mockResolvedValue(false);

      await responseDeadlineTask.run(context);

      expect(log.info).toHaveBeenCalledWith(
        { appointmentId: "a1", sent: 1, failed: 1 },
        "Deadline reminders handled",
      );
    });

    it("continues with the next Terminanfrage after an exception, and counts it", async () => {
      vi.mocked(listRemindersDue).mockResolvedValue(["a1", "a2"]);
      const broken = new Error("db down");
      vi.mocked(claimReminders)
        .mockRejectedValueOnce(broken)
        .mockResolvedValueOnce({ ...appointment, id: "a2" });
      vi.mocked(listGuestsToRemind).mockResolvedValue([emailOnly]);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 1 });

      expect(log.error).toHaveBeenCalledWith(
        { err: broken, appointmentId: "a1" },
        "Deadline reminders failed",
      );
      expect(sendDeadlineReminderEmail).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ appointmentId: "a2" }),
      );
    });
  });

  describe("deadline notices", () => {
    it("mails the judge the facts of the Terminanfrage", async () => {
      noticeDue();

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(claimDeadlineNotice).toHaveBeenCalledWith(db, "a1", TODAY);
      expect(sendDeadlineReachedEmail).toHaveBeenCalledExactlyOnceWith({
        to: "judge.b@example.com",
        appointmentId: "a1",
        aktenzeichen: "574 C 7/26",
        court: "Court X",
        responseDeadline: Temporal.PlainDate.from("2026-11-29"),
      });
    });

    it("claims the notice but mails nothing when the judge switched it off", async () => {
      noticeDue({ ...notice, notifyOnDeadlineReached: false });

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(claimDeadlineNotice).toHaveBeenCalledOnce();
      expect(sendDeadlineReachedEmail).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(
        { appointmentId: "a1", notifyOnDeadlineReached: false, waitingFor: 1 },
        "Deadline notice not mailed",
      );
    });

    it("claims the notice but mails nothing when every listed guest has answered", async () => {
      noticeDue({ ...notice, waitingFor: 0 });

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(sendDeadlineReachedEmail).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(
        { appointmentId: "a1", notifyOnDeadlineReached: true, waitingFor: 0 },
        "Deadline notice not mailed",
      );
    });

    it("mails nothing for a notice another run claimed", async () => {
      noticeDue(undefined);
      vi.mocked(claimDeadlineNotice).mockResolvedValue(undefined);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 0 });

      expect(sendDeadlineReachedEmail).not.toHaveBeenCalled();
    });

    it("counts a notice that was not mailed as a failure", async () => {
      noticeDue();
      vi.mocked(sendDeadlineReachedEmail).mockResolvedValue(false);

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 1 });
    });

    it("continues with the next notice after an exception, and counts it", async () => {
      vi.mocked(listDeadlineNoticesDue).mockResolvedValue(["a1", "a2"]);
      const broken = new Error("db down");
      vi.mocked(claimDeadlineNotice)
        .mockRejectedValueOnce(broken)
        .mockResolvedValueOnce({ ...notice, id: "a2" });

      expect(await responseDeadlineTask.run(context)).toEqual({ failures: 1 });

      expect(log.error).toHaveBeenCalledWith(
        { err: broken, appointmentId: "a1" },
        "Deadline notice failed",
      );
      expect(sendDeadlineReachedEmail).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ appointmentId: "a2" }),
      );
    });
  });

  it("adds the failures of reminders and notices", async () => {
    remindersDue([emailOnly]);
    vi.mocked(sendDeadlineReminderEmail).mockResolvedValue(false);
    vi.mocked(listDeadlineNoticesDue).mockResolvedValue(["a2"]);
    vi.mocked(claimDeadlineNotice).mockResolvedValue({ ...notice, id: "a2" });
    vi.mocked(sendDeadlineReachedEmail).mockResolvedValue(false);

    expect(await responseDeadlineTask.run(context)).toEqual({ failures: 2 });
  });
});

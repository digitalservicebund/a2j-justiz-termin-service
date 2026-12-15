// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log, logAudit } from "../infra/logging.ts";
import { sendDeadlineReminderEmail } from "./send-deadline-reminder-email.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/env.ts", () => ({ requireEnv: () => "http://localhost:3000" }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const reminder = {
  to: " Guest.A@Example.com ",
  messageId: "0f8c4b8e-1111-4222-8333-444455556666",
  token: "tok/1",
  appointmentId: "a1",
  participantId: "p1",
  aktenzeichen: "574 C 65412/26",
  court: null,
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
};

describe("sendDeadlineReminderEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the guest their personal survey link", async () => {
    expect(await sendDeadlineReminderEmail(reminder)).toBe(true);

    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      // A bounce quotes it, which ties the bounce to the reminder.
      messageId: "<0f8c4b8e-1111-4222-8333-444455556666@example.com>",
      from: { name: "Verhandlungstermin-Finder", address: "sender@example.com" },
      to: "guest.a@example.com",
      subject: "Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.",
    });
    expect(message.text).toContain(
      "http://localhost:3000/verhandlungstermin-finder/anfrage/tok%2F1",
    );
    expect(message.html).toContain(
      'href="http://localhost:3000/verhandlungstermin-finder/anfrage/tok%2F1"',
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it("tells the guest the Rückmeldedatum", async () => {
    await sendDeadlineReminderEmail(reminder);

    expect(sendMail.mock.calls[0]![0].text).toContain(
      "Rückmeldung spätestens am: Montag, 30. November 2026, 23:59 Uhr",
    );
  });

  it("records the mail in the audit log with the system as actor and ids only", async () => {
    await sendDeadlineReminderEmail(reminder);

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.sent", {
      kind: "deadline-reminder",
      actorId: "system",
      appointmentId: "a1",
      participantId: "p1",
      status: "sent",
    });
  });

  it("reports a delivery failure instead of throwing, and audits it", async () => {
    const failure = new Error("SMTP down");
    sendMail.mockRejectedValue(failure);

    expect(await sendDeadlineReminderEmail(reminder)).toBe(false);

    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a1", participantId: "p1" },
      "Failed to send deadline-reminder email",
    );
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "email.sent",
      expect.objectContaining({ kind: "deadline-reminder", actorId: "system", status: "failed" }),
    );
  });

  it("logs nothing personal", async () => {
    sendMail.mockRejectedValue(new Error("SMTP down"));

    await sendDeadlineReminderEmail(reminder);

    const logged = allLogged(log, logAudit);
    expect(logged).not.toContain("guest.a@example.com");
    expect(logged).not.toContain("tok/1");
    expect(logged).not.toContain("tok%2F1");
  });
});

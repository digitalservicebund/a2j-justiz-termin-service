// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { log, logAudit } from "../infra/logging.ts";
import { createSmtpTransport } from "../infra/smtp.ts";
import { sendTerminCreatedEmail } from "./send-termin-created-email.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/env.ts", () => ({ requireEnv: () => "http://localhost:3000" }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const notification = {
  to: " Judge.A@Example.com ",
  appointmentId: "a 1",
  actorId: "judge-1",
  aktenzeichen: "574 C 65412/26",
  court: null,
  sequence: 4,
  slots: [
    {
      id: "slot-1",
      start: Temporal.Instant.from("2026-09-17T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    },
  ],
};

describe("sendTerminCreatedEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the judge with the calendar attached and a link to the Termin", async () => {
    expect(await sendTerminCreatedEmail(notification)).toBe(true);

    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      from: { name: "Verhandlungstermin-Finder", address: "sender@example.com" },
      to: "judge.a@example.com",
    });
    // No bounce is tracked for it, so nodemailer makes up the Message-ID.
    expect(message).not.toHaveProperty("messageId");
    expect(message.text).toContain(
      "http://localhost:3000/verhandlungstermin-finder/overview/a%201",
    );
    expect(message.attachments.map(({ filename }: { filename: string }) => filename)).toContain(
      "terminanfrage.ics",
    );
    expect(close).toHaveBeenCalledOnce();

    // The calendar names the sending address as organizer and carries the sequence it was given.
    const calendar = message.attachments.find(
      ({ filename }: { filename: string }) => filename === "terminanfrage.ics",
    ).content;
    expect(calendar).toContain(
      'ORGANIZER;CN="Verhandlungstermin-Finder":mailto:sender@example.com',
    );
    expect(calendar).toContain("SEQUENCE:4");
  });

  it("records the mail in the audit log with ids only", async () => {
    await sendTerminCreatedEmail(notification);

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.sent", {
      kind: "termin-created",
      actorId: "judge-1",
      appointmentId: "a 1",
      status: "sent",
    });
  });

  it("logs a delivery failure instead of throwing, and still closes the transport", async () => {
    const failure = new Error("SMTP down");
    sendMail.mockRejectedValue(failure);

    expect(await sendTerminCreatedEmail(notification)).toBe(false);
    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a 1" },
      "Failed to send Terminanfrage-created email",
    );
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "email.sent",
      expect.objectContaining({ kind: "termin-created", status: "failed" }),
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it("logs a missing mail configuration instead of throwing", async () => {
    const failure = new Error('Missing required environment variable "SMTP_HOST"');
    vi.mocked(createSmtpTransport).mockImplementationOnce(() => {
      throw failure;
    });

    expect(await sendTerminCreatedEmail(notification)).toBe(false);
    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a 1" },
      "Failed to send Terminanfrage-created email",
    );
    expect(sendMail).not.toHaveBeenCalled();
  });
});

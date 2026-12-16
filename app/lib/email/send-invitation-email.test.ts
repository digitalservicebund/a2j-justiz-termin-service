// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log, logAudit } from "../infra/logging.ts";
import { sendInvitationEmail } from "./send-invitation-email.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/env.ts", () => ({ requireEnv: () => "http://localhost:3000" }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const invitation = {
  to: " Guest.A@Example.com ",
  messageId: "0f8c4b8e-1111-4222-8333-444455556666",
  token: "tok/1",
  actorId: "judge-1",
  appointmentId: "a1",
  participantId: "p1",
  aktenzeichen: "574 C 65412/26",
  court: null,
  responseDeadline: Temporal.PlainDate.from("2026-09-10"),
  slots: [
    {
      id: "slot-1",
      start: Temporal.Instant.from("2026-09-17T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    },
  ],
};

describe("sendInvitationEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the guest their personal survey link", async () => {
    expect(await sendInvitationEmail(invitation)).toBe(true);

    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      // A bounce quotes it, which ties the bounce to the invitation.
      messageId: "<0f8c4b8e-1111-4222-8333-444455556666@example.com>",
      from: { name: "Verhandlungstermin-Finder", address: "sender@example.com" },
      to: "guest.a@example.com",
      subject: "Einladung zur Terminanfrage",
    });
    expect(message.text).toContain(
      "http://localhost:3000/verhandlungstermin-finder/anfrage/tok%2F1",
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it("records the mail in the audit log with ids only", async () => {
    await sendInvitationEmail(invitation);

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.sent", {
      kind: "invitation",
      actorId: "judge-1",
      appointmentId: "a1",
      participantId: "p1",
      status: "sent",
    });
  });

  it("logs the Message-ID and the server's reply without addresses", async () => {
    const messageId = "<0f8c4b8e-1111-4222-8333-444455556666@example.com>";
    sendMail.mockResolvedValue({
      messageId,
      response: `250 2.0.0 Ok: queued as 4Xyz for <guest.a@example.com> ${messageId}`,
      accepted: ["guest.a@example.com"],
    });

    await sendInvitationEmail(invitation);

    expect(log.info).toHaveBeenCalledWith(
      {
        messageId,
        smtpResponse: `250 2.0.0 Ok: queued as 4Xyz for <[address]> ${messageId}`,
      },
      "E-mail sent",
    );
    expect(allLogged(log, logAudit)).not.toContain("guest.a@example.com");
  });

  it("counts the mail as sent even when the transport reports nothing to log", async () => {
    sendMail.mockResolvedValue(undefined);

    expect(await sendInvitationEmail(invitation)).toBe(true);
  });

  it("logs no Message-ID when the mail did not go out", async () => {
    sendMail.mockRejectedValue(new Error("SMTP down"));

    await sendInvitationEmail(invitation);

    expect(log.info).not.toHaveBeenCalledWith(expect.anything(), "E-mail sent");
  });

  it("tells the guest the Rückmeldedatum", async () => {
    await sendInvitationEmail(invitation);

    expect(sendMail.mock.calls[0]![0].text).toContain(
      "Rückmeldung spätestens am Donnerstag, 10. September 2026, 23:59 Uhr",
    );
  });

  it("reports a delivery failure instead of throwing", async () => {
    const failure = new Error("SMTP down");
    sendMail.mockRejectedValue(failure);

    expect(await sendInvitationEmail(invitation)).toBe(false);
    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a1", participantId: "p1" },
      "Failed to send invitation email",
    );
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "email.sent",
      expect.objectContaining({ kind: "invitation", status: "failed" }),
    );
  });
});

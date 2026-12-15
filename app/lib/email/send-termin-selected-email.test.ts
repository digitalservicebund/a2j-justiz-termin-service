// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log, logAudit } from "../infra/logging.ts";
import { sendTerminSelectedEmail } from "./send-termin-selected-email.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const notification = {
  to: " Person.A@Example.com ",
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  termin: {
    start: Temporal.Instant.from("2027-01-21T14:30:00Z"),
    end: Temporal.Instant.from("2027-01-21T16:00:00Z"),
  },
  appointmentId: "a1",
  participantId: "p1",
  actorId: "judge-1",
};

describe("sendTerminSelectedEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the guest with the Termin attached", async () => {
    expect(await sendTerminSelectedEmail(notification)).toBe(true);

    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      from: { name: "Verhandlungstermin-Finder", address: "sender@example.com" },
      to: "person.a@example.com",
      subject: "Court X hat einen Termin ausgewählt. 574 C 65412/26.",
    });
    expect(message.attachments.map(({ filename }: { filename: string }) => filename)).toEqual([
      "bmjv-logo.png",
      "termin.ics",
    ]);
    expect(close).toHaveBeenCalledOnce();
  });

  it("records the mail in the audit log with ids only", async () => {
    await sendTerminSelectedEmail(notification);

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.sent", {
      kind: "termin-selected",
      actorId: "judge-1",
      appointmentId: "a1",
      participantId: "p1",
      status: "sent",
    });
  });

  it("logs a failure with ids only instead of throwing", async () => {
    const failure = new Error("SMTP down");
    sendMail.mockRejectedValue(failure);

    expect(await sendTerminSelectedEmail(notification)).toBe(false);

    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a1", participantId: "p1" },
      "Failed to send Termin-selected email",
    );
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "email.sent",
      expect.objectContaining({ kind: "termin-selected", status: "failed" }),
    );
    const logged = allLogged(log, logAudit);
    expect(logged).not.toContain("example.com");
    expect(logged).not.toContain("574 C");
    expect(close).toHaveBeenCalledOnce();
  });
});

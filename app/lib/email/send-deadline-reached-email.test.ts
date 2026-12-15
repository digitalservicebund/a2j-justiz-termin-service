// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log, logAudit } from "../infra/logging.ts";
import { sendDeadlineReachedEmail } from "./send-deadline-reached-email.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/env.ts", () => ({ requireEnv: () => "http://localhost:3000" }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const notice = {
  to: " Judge.B@Example.com ",
  appointmentId: "a/1",
  aktenzeichen: "574 C 65412/26",
  court: null,
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
};

describe("sendDeadlineReachedEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the judge a link to review the windows", async () => {
    expect(await sendDeadlineReachedEmail(notice)).toBe(true);

    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      from: { name: "Verhandlungstermin-Finder", address: "sender@example.com" },
      to: "judge.b@example.com",
      subject: "Das Rückmeldedatum liegt in der Vergangenheit. 574 C 65412/26.",
    });
    expect(message.text).toContain(
      "http://localhost:3000/verhandlungstermin-finder/overview/a%2F1/select",
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it("records the mail in the audit log with the system as actor and ids only", async () => {
    await sendDeadlineReachedEmail(notice);

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.sent", {
      kind: "deadline-reached",
      actorId: "system",
      appointmentId: "a/1",
      status: "sent",
    });
  });

  it("reports a delivery failure instead of throwing, and audits it", async () => {
    const failure = new Error("SMTP down");
    sendMail.mockRejectedValue(failure);

    expect(await sendDeadlineReachedEmail(notice)).toBe(false);

    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a/1" },
      "Failed to send deadline-reached email",
    );
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "email.sent",
      expect.objectContaining({ kind: "deadline-reached", actorId: "system", status: "failed" }),
    );
  });

  it("logs nothing personal", async () => {
    sendMail.mockRejectedValue(new Error("SMTP down"));

    await sendDeadlineReachedEmail(notice);

    expect(allLogged(log, logAudit)).not.toContain("judge.b@example.com");
  });
});

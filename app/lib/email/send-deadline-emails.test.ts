// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { log } from "../infra/logging.ts";
import { sendDeadlineReachedEmail, sendDeadlineReminderEmail } from "./send-deadline-emails.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/env.ts", () => ({ requireEnv: () => "http://localhost:3000" }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const termin = {
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  responseDeadline: "2026-12-14",
};

describe("sendDeadlineReminderEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the guest their personal link and names the court of the code", async () => {
    expect(
      await sendDeadlineReminderEmail(termin, { email: "Guest.A@Example.com", token: "token-a" }),
    ).toBe(true);

    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      to: "guest.a@example.com",
      subject: "Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.",
    });
    expect(message.text).toContain(
      "http://localhost:3000/verhandlungstermin-finder/anfrage/token-a",
    );
    expect(message.text).toContain("Amtsgericht Biberach an der Riß");
  });

  it("logs and answers false when the mail does not go out", async () => {
    sendMail.mockRejectedValue(new Error("SMTP down"));

    expect(
      await sendDeadlineReminderEmail(termin, { email: "guest.a@example.com", token: "token-a" }),
    ).toBe(false);
    expect(log.error).toHaveBeenCalledWith(
      { err: expect.any(Error) },
      "Failed to send deadline reminder email",
    );
  });
});

describe("sendDeadlineReachedEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the judge a link to the Terminanfrage", async () => {
    expect(
      await sendDeadlineReachedEmail({
        ...termin,
        appointmentId: "a1",
        judgeEmail: "judge.a@example.com",
      }),
    ).toBe(true);

    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      to: "judge.a@example.com",
      subject: "Das Rückmeldedatum wurde erreicht. 574 C 65412/26.",
    });
    expect(message.text).toContain("http://localhost:3000/verhandlungstermin-finder/overview/a1");
  });
});

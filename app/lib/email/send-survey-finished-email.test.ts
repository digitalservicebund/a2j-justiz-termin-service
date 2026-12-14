// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toAnsweredSlot, type ResponseOverview } from "../../core/domain/availability.ts";
import { log, logAudit } from "../infra/logging.ts";
import { sendSurveyFinishedEmail } from "./send-survey-finished-email.ts";

const { sendMail, close } = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));

vi.mock("../infra/smtp.ts", () => ({ createSmtpTransport: vi.fn(() => ({ sendMail, close })) }));
vi.mock("../infra/env.ts", () => ({ requireEnv: () => "http://localhost:3000" }));
vi.mock("../infra/secrets.ts", () => ({ requireSecret: () => "sender@example.com" }));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const s1 = { start: new Date("2026-09-17T07:00:00Z"), end: new Date("2026-09-17T08:30:00Z") };

const overview: ResponseOverview = {
  appointmentId: "a 1",
  aktenzeichen: "574 C 65412/26",
  courtCode: null,
  judgeEmail: " Judge.A@Example.com ",
  calendarSequence: 3,
  slots: [
    toAnsweredSlot({ id: "s1", ...s1 }, [
      { participantId: "p1", name: "Guest A", available: false, windows: [] },
    ]),
  ],
};

describe("sendSurveyFinishedEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendMail.mockResolvedValue({});
  });

  it("mails the judge with links to the Termin and to a new Terminanfrage", async () => {
    expect(await sendSurveyFinishedEmail(overview, "no-window", "p1")).toBe(true);

    const message = sendMail.mock.calls[0]![0];
    expect(message).toMatchObject({
      from: { name: "Verhandlungstermin-Finder", address: "sender@example.com" },
      to: "judge.a@example.com",
      subject: "Kein Zeitfenster passt allen Verfahrensbeteiligten. 574 C 65412/26.",
    });
    expect(message.text).toContain(
      "http://localhost:3000/verhandlungstermin-finder/overview/a%201",
    );
    expect(message.text).toContain("http://localhost:3000/verhandlungstermin-finder/overview/new");
    expect(message.attachments.map(({ filename }: { filename: string }) => filename)).toContain(
      "terminanfrage.ics",
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it("records the mail in the audit log, with the guest who finished it as the actor", async () => {
    await sendSurveyFinishedEmail(overview, "all-answered", "p1");

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.sent", {
      kind: "survey-finished",
      actorId: "p1",
      appointmentId: "a 1",
      status: "sent",
    });
  });

  it("names the court of the code in GDS.Gerichte", async () => {
    await sendSurveyFinishedEmail({ ...overview, courtCode: "B2402" }, "all-answered", "p1");

    expect(sendMail.mock.calls[0]![0].text).toContain("Amtsgericht Biberach an der Riß");
  });

  it("logs a delivery failure instead of throwing", async () => {
    const failure = new Error("SMTP down");
    sendMail.mockRejectedValue(failure);

    expect(await sendSurveyFinishedEmail(overview, "all-answered", "p1")).toBe(false);
    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a 1" },
      "Failed to send survey-finished email",
    );
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "email.sent",
      expect.objectContaining({ kind: "survey-finished", status: "failed" }),
    );
  });
});

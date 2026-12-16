// @vitest-environment node
import type { AddressInfo } from "node:net";

import { ImapFlow } from "imapflow";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";
import { createImapServer, Mailbox } from "~tests/mock-services/fake-imap-core";

import { markEmailBounced } from "../adapters/appointments/bounces.server.ts";
import { createImapClient } from "../lib/infra/imap.ts";
import { log, logAudit } from "../lib/infra/logging.ts";
import type { DailyContext } from "./daily.ts";
import { emailBouncesTask } from "./email-bounces.ts";

vi.mock("../adapters/appointments/bounces.server.ts", () => ({ markEmailBounced: vi.fn() }));
vi.mock("../lib/infra/imap.ts", () => ({ createImapClient: vi.fn() }));
vi.mock("../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const db = {} as DailyContext["db"];
const context = { db, now: Temporal.Now.instant(), ervClient: vi.fn() } as DailyContext;

const ID = "0f8c4b8e-1111-4222-8333-444455556666";

// A bounce as a mail server sends it back: by default a permanent failure of the mail with ID.
function bounce({
  status = "5.1.1",
  messageId = ID,
}: { status?: string; messageId?: string } = {}) {
  return [
    "From: Mail Delivery System <mailer-daemon@example.com>",
    "To: jts@example.com",
    "Subject: Undelivered Mail Returned to Sender",
    'Content-Type: multipart/report; report-type=delivery-status; boundary="B"',
    "",
    "--B",
    "Content-Type: text/plain",
    "",
    "Your message to person.a@example.com could not be delivered.",
    "--B",
    "Content-Type: message/delivery-status",
    "",
    "Reporting-MTA: dns; mx.example.com",
    "",
    "Final-Recipient: rfc822; person.a@example.com",
    `Action: ${status.startsWith("5") ? "failed" : "delayed"}`,
    `Status: ${status}`,
    "",
    "--B",
    "Content-Type: text/rfc822-headers",
    "",
    "To: person.a@example.com",
    `Message-ID: <${messageId}@example.com>`,
    "--B--",
    "",
  ].join("\r\n");
}

const reply = ["From: Person A <person.a@example.com>", "Subject: Re: Einladung", "", "Danke"].join(
  "\r\n",
);

const mailbox = new Mailbox();
const server = createImapServer(mailbox);

beforeEach(async () => {
  vi.clearAllMocks();
  mailbox.clear();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  vi.mocked(createImapClient).mockImplementation(
    () =>
      new ImapFlow({
        host: "127.0.0.1",
        port,
        secure: false,
        auth: { user: "jts@example.com", pass: "dummy" },
        logger: false,
        disableAutoIdle: true,
      }),
  );
  vi.mocked(markEmailBounced).mockResolvedValue({
    kind: "invitation",
    id: "i1",
    participantId: "p1",
    appointmentId: "a1",
  });
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("emailBouncesTask", () => {
  it("marks the invitation of a permanent bounce as bounced, audits it and deletes the bounce", async () => {
    mailbox.add(bounce());

    expect(await emailBouncesTask.run(context)).toEqual({ failures: 0 });

    expect(markEmailBounced).toHaveBeenCalledExactlyOnceWith(db, ID);
    expect(logAudit).toHaveBeenCalledExactlyOnceWith("email.bounced", {
      actorId: "system",
      appointmentId: "a1",
      participantId: "p1",
      invitationId: "i1",
    });
    expect(mailbox.list()).toEqual([]);
    expect(log.info).toHaveBeenCalledWith(
      { bounced: 1, unmatched: 0, failed: 0 },
      "E-mail bounces handled",
    );
  });

  it("names a reminder by its id", async () => {
    vi.mocked(markEmailBounced).mockResolvedValue({
      kind: "reminder",
      id: "r1",
      participantId: "p1",
      appointmentId: "a1",
    });
    mailbox.add(bounce());

    await emailBouncesTask.run(context);

    expect(logAudit).toHaveBeenCalledWith(
      "email.bounced",
      expect.objectContaining({ reminderId: "r1" }),
    );
  });

  it("deletes a permanent bounce that belongs to no invitation or reminder", async () => {
    vi.mocked(markEmailBounced).mockResolvedValue(undefined);
    mailbox.add(bounce());

    expect(await emailBouncesTask.run(context)).toEqual({ failures: 0 });

    expect(logAudit).not.toHaveBeenCalled();
    expect(mailbox.list()).toEqual([]);
    expect(log.info).toHaveBeenCalledWith(
      { bounced: 0, unmatched: 1, failed: 0 },
      "E-mail bounces handled",
    );
  });

  it("logs the quoted Message-ID of a bounce that matches no sent e-mail", async () => {
    vi.mocked(markEmailBounced).mockResolvedValue(undefined);
    mailbox.add(bounce());

    await emailBouncesTask.run(context);

    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      { reason: "no-sent-email", messageId: `<${ID}@example.com>` },
      "E-mail bounce matches no invitation or reminder",
    );
  });

  it("logs the part types of a bounce that quotes no Message-ID", async () => {
    mailbox.add(bounce().replace(/^Message-ID:.*\r\n/m, ""));

    expect(await emailBouncesTask.run(context)).toEqual({ failures: 0 });

    expect(markEmailBounced).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      {
        reason: "no-message-id",
        partTypes: ["text/plain", "message/delivery-status", "text/rfc822-headers"],
      },
      "E-mail bounce matches no invitation or reminder",
    );
    expect(log.info).toHaveBeenCalledWith(
      { bounced: 0, unmatched: 1, failed: 0 },
      "E-mail bounces handled",
    );
  });

  it("logs nothing about a bounce it matched beyond the audit event", async () => {
    mailbox.add(bounce());

    await emailBouncesTask.run(context);

    expect(log.warn).not.toHaveBeenCalled();
  });

  it("leaves temporary failures and all other mail in the mailbox", async () => {
    const delayed = bounce({ status: "4.4.1" });
    mailbox.add(delayed);
    mailbox.add(reply);

    expect(await emailBouncesTask.run(context)).toEqual({ failures: 0 });

    expect(markEmailBounced).not.toHaveBeenCalled();
    expect(mailbox.list().map(({ raw }) => raw)).toEqual([delayed, reply]);
  });

  it("keeps a bounce it could not record for the next run and counts it as a failure", async () => {
    const error = new Error("database unavailable");
    vi.mocked(markEmailBounced).mockRejectedValueOnce(error);
    const first = bounce();
    mailbox.add(first);
    mailbox.add(bounce({ messageId: "11111111-2222-4333-8444-555566667777" }));

    expect(await emailBouncesTask.run(context)).toEqual({ failures: 1 });

    expect(log.error).toHaveBeenCalledWith({ err: error }, "E-mail bounce not handled");
    expect(mailbox.list().map(({ raw }) => raw)).toEqual([first]);
  });

  it("fails as a whole when the mailbox cannot be reached", async () => {
    await new Promise((resolve) => server.close(resolve));

    await expect(emailBouncesTask.run(context)).rejects.toThrow(/ECONNREFUSED|connect/i);

    // afterEach closes it again.
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  });

  it("logs no addresses or anything else from the bounce but the Message-ID", async () => {
    // The first bounce matches no e-mail, the second one does.
    vi.mocked(markEmailBounced).mockResolvedValueOnce(undefined);
    mailbox.add(bounce({ messageId: "11111111-2222-4333-8444-555566667777" }));
    mailbox.add(bounce());
    mailbox.add(bounce().replace(/^Message-ID:.*\r\n/m, ""));

    await emailBouncesTask.run(context);

    const logged = allLogged(log, logAudit);
    for (const address of [
      "person.a@example.com",
      "jts@example.com",
      "mailer-daemon@example.com",
    ]) {
      expect(logged).not.toContain(address);
    }
    expect(logged).not.toContain("could not be delivered");
    expect(logged).not.toContain("Undelivered");
    // Only the unmatched bounce names its Message-ID, the matched one is audited with ids.
    expect(logged).toContain("11111111-2222-4333-8444-555566667777");
    expect(logged).not.toContain(ID);
  });
});

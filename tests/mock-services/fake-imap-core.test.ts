// @vitest-environment node
import type { AddressInfo } from "node:net";

import { ImapFlow } from "imapflow";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createImapServer, inSet, Mailbox, route, tokenize } from "./fake-imap-core.ts";

const mail = (contentType: string, subject: string) =>
  [`Content-Type: ${contentType}`, `Subject: ${subject}`, "", "Body"].join("\r\n");

describe("the fake IMAP server, with the real imapflow client", () => {
  const mailbox = new Mailbox();
  const server = createImapServer(mailbox);
  let client: ImapFlow;

  beforeEach(async () => {
    mailbox.clear();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    client = new ImapFlow({
      host: "127.0.0.1",
      port,
      secure: false,
      auth: { user: "jts@example.com", pass: "dummy" },
      logger: false,
      disableAutoIdle: true,
    });
  });

  afterEach(async () => {
    await client.logout().catch(() => client.close());
    await new Promise((resolve) => server.close(resolve));
  });

  it("finds mails by header, fetches them whole and deletes them", async () => {
    mailbox.add(mail("text/plain", "Hello"));
    const report = mail('multipart/report; report-type=delivery-status; boundary="B"', "Bounce");
    const bounceUid = mailbox.add(report);

    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = await client.search(
        { header: { "content-type": "delivery-status" } },
        { uid: true },
      );
      expect(uids).toEqual([bounceUid]);

      const message = await client.fetchOne(String(bounceUid), { source: true }, { uid: true });
      expect(message && message.source?.toString()).toBe(report);

      expect(await client.messageDelete(String(bounceUid), { uid: true })).toBe(true);
    } finally {
      lock.release();
    }

    expect(mailbox.list().map(({ raw }) => raw)).toEqual([mail("text/plain", "Hello")]);
  });

  it("finds nothing in an empty mailbox", async () => {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      expect(
        await client.search({ header: { "content-type": "delivery-status" } }, { uid: true }),
      ).toEqual([]);
    } finally {
      lock.release();
    }
  });
});

describe("tokenize", () => {
  it("splits atoms, quoted strings with escapes and lists", () => {
    expect(tokenize('A1 UID FETCH 1:* (UID BODY.PEEK[]) "a \\"b\\""')).toEqual([
      "A1",
      "UID",
      "FETCH",
      "1:*",
      "(UID BODY.PEEK[])",
      'a "b"',
    ]);
  });
});

describe("inSet", () => {
  it("reads numbers, ranges and *", () => {
    expect(inSet("1:3,7", 2, 10)).toBe(true);
    expect(inSet("1:3,7", 5, 10)).toBe(false);
    expect(inSet("4:*", 10, 10)).toBe(true);
    expect(inSet("*", 9, 10)).toBe(false);
  });
});

describe("route", () => {
  it("adds, lists and clears mails", () => {
    const mailbox = new Mailbox();
    expect(route(mailbox, "POST", "/messages", "raw mail")).toMatchObject({
      status: 201,
      body: JSON.stringify({ uid: 1 }),
    });
    expect(JSON.parse(route(mailbox, "GET", "/messages", "").body)).toEqual({
      messages: [{ uid: 1, raw: "raw mail" }],
    });
    route(mailbox, "DELETE", "/messages", "");
    expect(mailbox.list()).toEqual([]);
    expect(route(mailbox, "GET", "/health", "").status).toBe(200);
    expect(route(mailbox, "GET", "/other", "").status).toBe(404);
  });
});

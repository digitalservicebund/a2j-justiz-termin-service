import { describe, expect, it } from "vitest";

import { readBounceReport } from "./bounce-report.ts";

const ID = "0f8c4b8e-1111-4222-8333-444455556666";

type Report = {
  contentType?: string;
  recipients?: string[];
  original?: string;
  originalType?: string;
  originalEncoding?: string;
};

const recipient = (action: string, status: string) =>
  [
    "Final-Recipient: rfc822; person.a@example.com",
    `Action: ${action}`,
    `Status: ${status}`,
    "Diagnostic-Code: smtp; 550 5.1.1 user unknown",
  ].join("\r\n");

const originalMail = [
  "From: Verhandlungstermin-Finder <jts@example.com>",
  "To: person.a@example.com",
  `Message-ID: <${ID}@example.com>`,
  "Subject: Einladung",
  "",
  "Hallo",
].join("\r\n");

// A bounce as a mail server sends it back, by default a permanent failure quoting the whole mail.
function report({
  contentType = 'multipart/report; report-type=delivery-status; boundary="B"',
  recipients = [recipient("failed", "5.1.1")],
  original = originalMail,
  originalType = "message/rfc822",
  originalEncoding,
}: Report = {}) {
  return [
    "From: Mail Delivery System <mailer-daemon@example.com>",
    "To: jts@example.com",
    "Subject: Undelivered Mail Returned to Sender",
    "MIME-Version: 1.0",
    `Content-Type: ${contentType}`,
    "",
    "This is a MIME-encapsulated message.",
    "--B",
    "Content-Type: text/plain",
    "",
    "Your message could not be delivered.",
    "--B",
    "Content-Type: message/delivery-status",
    "",
    "Reporting-MTA: dns; mx.example.com",
    "",
    recipients.join("\r\n\r\n"),
    "",
    "--B",
    `Content-Type: ${originalType}`,
    ...(originalEncoding ? [`Content-Transfer-Encoding: ${originalEncoding}`] : []),
    "",
    original,
    "--B--",
    "",
  ].join("\r\n");
}

describe("readBounceReport", () => {
  it("reads a permanent failure and the id of the original Message-ID", () => {
    expect(readBounceReport(report())).toMatchObject({ kind: "permanent", messageId: ID });
  });

  it("reads the Message-ID from a quoted header only (text/rfc822-headers)", () => {
    const headersOnly = originalMail.split("\r\n\r\n")[0]!;
    expect(
      readBounceReport(report({ original: headersOnly, originalType: "text/rfc822-headers" })),
    ).toMatchObject({ kind: "permanent", messageId: ID });
  });

  it("reads a quoted mail that the server encoded in base64", () => {
    const encoded = Buffer.from(originalMail)
      .toString("base64")
      .replace(/(.{76})/g, "$1\r\n");
    expect(
      readBounceReport(report({ original: encoded, originalEncoding: "base64" })),
    ).toMatchObject({
      kind: "permanent",
      messageId: ID,
    });
  });

  it("joins a folded Message-ID header", () => {
    const folded = originalMail.replace(`Message-ID: <${ID}`, `Message-ID:\r\n <${ID}`);
    expect(readBounceReport(report({ original: folded }))).toMatchObject({
      kind: "permanent",
      messageId: ID,
    });
  });

  it("accepts an unquoted boundary and parameters in any case", () => {
    const contentType = "Multipart/Report; Boundary=B; Report-Type=delivery-status";
    expect(readBounceReport(report({ contentType }))).toMatchObject({
      kind: "permanent",
      messageId: ID,
    });
  });

  it("counts as permanent when one of several recipients failed for good", () => {
    const recipients = [recipient("delayed", "4.4.1"), recipient("failed", "5.2.2")];
    expect(readBounceReport(report({ recipients }))).toMatchObject({
      kind: "permanent",
      messageId: ID,
    });
  });

  it("calls a delay or a temporary failure temporary", () => {
    expect(readBounceReport(report({ recipients: [recipient("delayed", "4.4.1")] }))).toEqual({
      kind: "temporary",
    });
    expect(readBounceReport(report({ recipients: [recipient("failed", "4.2.2")] }))).toEqual({
      kind: "temporary",
    });
  });

  it("gives no id when the report does not quote the original Message-ID", () => {
    const withoutId = originalMail.replace(/^Message-ID:.*\r\n/m, "");
    expect(readBounceReport(report({ original: withoutId }))).toMatchObject({
      kind: "permanent",
      messageId: null,
    });
  });

  it("does not take a Message-ID from the body of the quoted mail", () => {
    const inBody = originalMail
      .replace(/^Message-ID:.*\r\n/m, "")
      .replace("Hallo", `Message-ID: <${ID}@example.com>`);
    expect(readBounceReport(report({ original: inBody }))).toMatchObject({
      kind: "permanent",
      messageId: null,
    });
  });

  it("gives the whole quoted Message-ID and the types of the parts, for the log", () => {
    expect(readBounceReport(report())).toEqual({
      kind: "permanent",
      messageId: ID,
      originalMessageId: `<${ID}@example.com>`,
      partTypes: ["text/plain", "message/delivery-status", "message/rfc822"],
    });
  });

  it("gives a Message-ID that is not the app's, so the log shows what the server quoted", () => {
    const foreign = originalMail.replace(`<${ID}@example.com>`, "<abc.123@mail.example.net>");
    expect(readBounceReport(report({ original: foreign }))).toMatchObject({
      messageId: "abc.123",
      originalMessageId: "<abc.123@mail.example.net>",
    });
  });

  it("names the type of an original part it does not read", () => {
    expect(readBounceReport(report({ originalType: "message/global-headers" }))).toEqual({
      kind: "permanent",
      messageId: null,
      originalMessageId: null,
      partTypes: ["text/plain", "message/delivery-status", "message/global-headers"],
    });
  });

  it("ignores mails that are not delivery status notifications", () => {
    expect(readBounceReport(originalMail)).toEqual({ kind: "none" });
    const outOfOffice = report({ contentType: 'multipart/mixed; boundary="B"' });
    expect(readBounceReport(outOfOffice)).toEqual({ kind: "none" });
    const otherReport = report({
      contentType: 'multipart/report; report-type=disposition-notification; boundary="B"',
    });
    expect(readBounceReport(otherReport)).toEqual({ kind: "none" });
  });
});

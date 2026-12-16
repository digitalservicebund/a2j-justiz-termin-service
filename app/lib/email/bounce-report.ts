// Reads a bounce: a delivery status notification (DSN, RFC 3464) that a mail server sends back to
// the sender's mailbox when it could not deliver a mail. It is a multipart/report with
// report-type=delivery-status. One part (message/delivery-status) says per recipient whether the
// delivery failed and with which status code, another part quotes the original mail
// (message/rfc822) or only its header (text/rfc822-headers), with the Message-ID the app gave it
// (see deliver-email.ts).
//
// Only what the job needs comes out of it: whether the failure is permanent and the id in the
// original Message-ID, plus what the job logs when that id matches no mail. The addresses and the
// server's diagnostic stay inside.

export type BounceReport =
  // A permanent failure (status 5.x.x), for the mail with this id. The id is null when the report
  // does not quote a Message-ID of the form <id@domain>. For the log, when the id matches no mail:
  // originalMessageId is the whole quoted Message-ID (<id@domain>), partTypes the content types of
  // the report's parts, which show a layout the reader does not know.
  | {
      kind: "permanent";
      messageId: string | null;
      originalMessageId: string | null;
      partTypes: string[];
    }
  // A delay or a temporary failure (4.x.x): the server keeps trying, nothing failed yet.
  | { kind: "temporary" }
  // Not a delivery status notification.
  | { kind: "none" };

type Part = { headers: Map<string, string>; body: string };

// Splits a message or a MIME part into its header fields (names in lower case, folded lines joined)
// and its body.
function splitPart(source: string): Part {
  const match = /\r?\n\r?\n/.exec(source);
  const head = match ? source.slice(0, match.index) : source;
  const body = match ? source.slice(match.index + match[0].length) : "";
  const headers = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    // The first occurrence counts, as for the Message-ID of the original mail.
    if (!headers.has(name)) headers.set(name, line.slice(colon + 1).trim());
  }
  return { headers, body };
}

// "multipart/report; report-type=delivery-status; boundary=B" → type and lower-case parameters.
function contentType(value: string | undefined) {
  const [type = "", ...rest] = (value ?? "text/plain").split(";");
  const params = new Map<string, string>();
  for (const param of rest) {
    const equals = param.indexOf("=");
    if (equals < 0) continue;
    const name = param.slice(0, equals).trim().toLowerCase();
    const raw = param.slice(equals + 1).trim();
    params.set(name, raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw);
  }
  return { type: type.trim().toLowerCase(), params };
}

// The body of a part as text. These parts are usually 7bit, but some servers encode them.
function decode({ headers, body }: Part): string {
  const encoding = (headers.get("content-transfer-encoding") ?? "").toLowerCase();
  if (encoding === "base64") return Buffer.from(body.replace(/\s+/g, ""), "base64").toString();
  if (encoding === "quoted-printable") {
    return body
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  }
  return body;
}

function partsOf(body: string, boundary: string): Part[] {
  const delimiter = `--${boundary}`;
  const sections = body.split(delimiter);
  // Before the first delimiter is the preamble; "--" after the last one closes the multipart.
  return sections
    .slice(1)
    .filter((section) => !section.startsWith("--"))
    .map((section) => splitPart(section.replace(/^[ \t]*\r?\n/, "")));
}

// The status fields of the recipients in a message/delivery-status part. The first block is about
// the reporting server; each following one is about one recipient.
function recipientStatuses(deliveryStatus: string) {
  return deliveryStatus
    .split(/\r?\n[ \t]*\r?\n/)
    .slice(1)
    .map((block) => splitPart(`${block}\r\n\r\n`).headers)
    .filter((fields) => fields.has("action") || fields.has("status"));
}

const isPermanent = (fields: Map<string, string>) =>
  (fields.get("action") ?? "").toLowerCase() === "failed" &&
  (fields.get("status") ?? "").trim().startsWith("5.");

// "<0f8c…@example.com>" → the whole Message-ID and its id "0f8c…".
function messageIdOf(header: string | undefined) {
  const match = /<([^@<>\s]+)@[^<>\s]+>/.exec(header ?? "");
  return match ? { full: match[0], id: match[1]! } : null;
}

export function readBounceReport(source: string): BounceReport {
  const message = splitPart(source);
  const { type, params } = contentType(message.headers.get("content-type"));
  const boundary = params.get("boundary");
  if (type !== "multipart/report" || params.get("report-type") !== "delivery-status" || !boundary) {
    return { kind: "none" };
  }

  const parts = partsOf(message.body, boundary);
  const statusPart = parts.find(
    (part) => contentType(part.headers.get("content-type")).type === "message/delivery-status",
  );
  if (!statusPart) return { kind: "none" };
  if (!recipientStatuses(decode(statusPart)).some(isPermanent)) return { kind: "temporary" };

  const original = parts.find((part) =>
    ["message/rfc822", "text/rfc822-headers"].includes(
      contentType(part.headers.get("content-type")).type,
    ),
  );
  const quoted = original
    ? messageIdOf(splitPart(decode(original)).headers.get("message-id"))
    : null;
  return {
    kind: "permanent",
    messageId: quoted?.id ?? null,
    originalMessageId: quoted?.full ?? null,
    partTypes: parts.map((part) => contentType(part.headers.get("content-type")).type),
  };
}

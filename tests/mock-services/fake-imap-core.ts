// The core of the fake IMAP server (fake-imap.ts): a mailbox in memory and just enough IMAP4rev1
// (RFC 3501) for what the daily job asks of the real mailbox (see app/jobs/email-bounces.ts):
// LOGIN, SELECT INBOX, SEARCH by header, FETCH the whole message, STORE \Deleted, EXPUNGE and
// LOGOUT. It accepts any login, has no TLS and announces no extensions, so imapflow uses nothing
// else. Tests put mails in with add() and see with list() what is left.
import { createServer, type Server, type Socket } from "node:net";

type StoredMessage = { uid: number; raw: string; flags: Set<string> };

export class Mailbox {
  #messages: StoredMessage[] = [];
  #nextUid = 1;

  add(raw: string): number {
    const uid = this.#nextUid++;
    this.#messages.push({ uid, raw, flags: new Set() });
    return uid;
  }

  list(): ReadonlyArray<{ uid: number; raw: string }> {
    return this.#messages.map(({ uid, raw }) => ({ uid, raw }));
  }

  clear() {
    this.#messages = [];
  }

  get messages(): readonly StoredMessage[] {
    return this.#messages;
  }

  get nextUid() {
    return this.#nextUid;
  }

  // Removes the messages marked \Deleted and returns their sequence numbers, highest first, so
  // each number is still valid when the client reads it.
  expunge(): number[] {
    const gone: number[] = [];
    for (let index = this.#messages.length - 1; index >= 0; index -= 1) {
      if (this.#messages[index]!.flags.has("\\Deleted")) {
        gone.push(index + 1);
        this.#messages.splice(index, 1);
      }
    }
    return gone;
  }
}

const CAPABILITY = "IMAP4rev1";

// Splits the arguments of a command into atoms, quoted strings and parenthesised lists.
export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let index = 0;
  while (index < input.length) {
    const char = input[index]!;
    if (char === " ") {
      index += 1;
    } else if (char === '"') {
      let value = "";
      index += 1;
      while (index < input.length && input[index] !== '"') {
        if (input[index] === "\\") index += 1;
        value += input[index] ?? "";
        index += 1;
      }
      tokens.push(value);
      index += 1;
    } else if (char === "(") {
      let depth = 0;
      const start = index;
      do {
        if (input[index] === "(") depth += 1;
        if (input[index] === ")") depth -= 1;
        index += 1;
      } while (depth > 0 && index < input.length);
      tokens.push(input.slice(start, index));
    } else {
      const start = index;
      // An atom such as BODY.PEEK[] or 1:*; a section in brackets may contain spaces.
      let inBrackets = false;
      while (index < input.length && (inBrackets || input[index] !== " ")) {
        if (input[index] === "[") inBrackets = true;
        if (input[index] === "]") inBrackets = false;
        index += 1;
      }
      tokens.push(input.slice(start, index));
    }
  }
  return tokens;
}

// "1:3,5,7:*" → whether a number is in the set, with * as the highest number there is.
export function inSet(set: string, value: number, highest: number): boolean {
  return set.split(",").some((range) => {
    const [from, to = from] = range
      .split(":")
      .map((bound) => (bound === "*" ? highest : Number(bound)));
    return value >= Math.min(from!, to!) && value <= Math.max(from!, to!);
  });
}

function matches(message: StoredMessage, criteria: string[]): boolean {
  for (let index = 0; index < criteria.length; index += 1) {
    const key = criteria[index]!.toUpperCase();
    if (key === "ALL") continue;
    if (key === "HEADER") {
      const field = criteria[index + 1]!.toLowerCase();
      const value = criteria[index + 2]!.toLowerCase();
      index += 2;
      const head = message.raw.split(/\r?\n\r?\n/)[0]!.replace(/\r?\n[ \t]+/g, " ");
      const line = head
        .split(/\r?\n/)
        .find((candidate) => candidate.toLowerCase().startsWith(`${field}:`));
      if (!line || !line.toLowerCase().includes(value)) return false;
      continue;
    }
    if (key === "UID") {
      const set = criteria[index + 1]!;
      index += 1;
      if (!inSet(set, message.uid, Number.MAX_SAFE_INTEGER)) return false;
      continue;
    }
    if (key === "UNDELETED") {
      if (message.flags.has("\\Deleted")) return false;
      continue;
    }
    // A criterion this fake does not know: better no match than a wrong one.
    return false;
  }
  return true;
}

const flagList = (flags: Set<string>) => `(${[...flags].join(" ")})`;

// One client connection.
class Session {
  #selected = false;
  #buffer = "";
  // A command waiting for the rest of a literal ({n} at the end of a line).
  #pending: { line: string; bytes: number } | undefined;

  // No parameter properties: Node runs this file by stripping the types, which cannot handle them.
  readonly #socket: Socket;
  readonly #mailbox: Mailbox;

  constructor(socket: Socket, mailbox: Mailbox) {
    this.#socket = socket;
    this.#mailbox = mailbox;
    socket.setEncoding("latin1");
    socket.on("data", (chunk: string) => this.#receive(chunk));
    socket.on("error", () => socket.destroy());
    this.#send(`* OK [CAPABILITY ${CAPABILITY}] fake IMAP ready`);
  }

  #send(line: string) {
    this.#socket.write(`${line}\r\n`, "latin1");
  }

  #receive(chunk: string) {
    this.#buffer += chunk;
    for (;;) {
      if (this.#pending) {
        if (this.#buffer.length < this.#pending.bytes) return;
        const literal = this.#buffer.slice(0, this.#pending.bytes);
        this.#buffer = this.#buffer.slice(this.#pending.bytes);
        const end = this.#buffer.indexOf("\r\n");
        if (end < 0) {
          this.#buffer = literal + this.#buffer;
          return;
        }
        const rest = this.#buffer.slice(0, end);
        this.#buffer = this.#buffer.slice(end + 2);
        const line = `${this.#pending.line}"${literal.replace(/(["\\])/g, "\\$1")}"${rest}`;
        this.#pending = undefined;
        if (!this.#literal(line)) this.#command(line);
        continue;
      }
      const end = this.#buffer.indexOf("\r\n");
      if (end < 0) return;
      const line = this.#buffer.slice(0, end);
      this.#buffer = this.#buffer.slice(end + 2);
      if (!this.#literal(line)) this.#command(line);
    }
  }

  // A line that ends with a literal announcement waits for its bytes. Returns whether it does.
  #literal(line: string): boolean {
    const match = /\{(\d+)(\+?)\}$/.exec(line);
    if (!match) return false;
    this.#pending = { line: line.slice(0, match.index), bytes: Number(match[1]) };
    if (!match[2]) this.#send("+ go ahead");
    return true;
  }

  #command(line: string) {
    const [tag = "*", name = "", ...args] = tokenize(line);
    let command = name.toUpperCase();
    let uid = false;
    let rest = args;
    if (command === "UID") {
      uid = true;
      command = (args[0] ?? "").toUpperCase();
      rest = args.slice(1);
    }
    const ok = (text = `${command} completed`) => this.#send(`${tag} OK ${text}`);
    const no = (text: string) => this.#send(`${tag} NO ${text}`);
    const messages = this.#mailbox.messages;

    switch (command) {
      case "CAPABILITY":
        this.#send(`* CAPABILITY ${CAPABILITY}`);
        return ok();
      case "NOOP":
        return ok();
      case "LOGIN":
        return ok(`[CAPABILITY ${CAPABILITY}] Logged in`);
      case "LIST":
      case "LSUB": {
        // imapflow asks for the hierarchy delimiter (pattern "") and for INBOX before it selects.
        const pattern = rest[1] ?? "";
        if (pattern === "") this.#send(`* ${command} (\\Noselect) "/" ""`);
        else if (["INBOX", "*", "%"].includes(pattern.toUpperCase())) {
          this.#send(`* ${command} () "/" INBOX`);
        }
        return ok();
      }
      case "SELECT":
      case "EXAMINE":
        if ((rest[0] ?? "").toUpperCase() !== "INBOX") return no("Only INBOX exists");
        this.#selected = true;
        this.#send("* FLAGS (\\Seen \\Deleted)");
        this.#send(`* ${messages.length} EXISTS`);
        this.#send("* 0 RECENT");
        this.#send("* OK [PERMANENTFLAGS (\\Seen \\Deleted)] Flags permitted");
        this.#send("* OK [UIDVALIDITY 1] UIDs valid");
        this.#send(`* OK [UIDNEXT ${this.#mailbox.nextUid}] Predicted next UID`);
        return ok(`[${command === "SELECT" ? "READ-WRITE" : "READ-ONLY"}] ${command} completed`);
      case "SEARCH": {
        if (!this.#selected) return no("Select a mailbox first");
        const found = messages.flatMap((message, index) =>
          matches(message, rest) ? [uid ? message.uid : index + 1] : [],
        );
        this.#send(`* SEARCH${found.map((value) => ` ${value}`).join("")}`);
        return ok();
      }
      case "FETCH": {
        if (!this.#selected) return no("Select a mailbox first");
        const [set = "", items = ""] = rest;
        const wanted = items.toUpperCase();
        const highest = uid
          ? Math.max(0, ...messages.map((message) => message.uid))
          : messages.length;
        messages.forEach((message, index) => {
          if (!inSet(set, uid ? message.uid : index + 1, highest)) return;
          const parts = [`UID ${message.uid}`];
          if (wanted.includes("FLAGS")) parts.push(`FLAGS ${flagList(message.flags)}`);
          if (
            wanted.includes("BODY[]") ||
            wanted.includes("BODY.PEEK[]") ||
            wanted.includes("RFC822")
          ) {
            const length = Buffer.byteLength(message.raw, "latin1");
            parts.push(`BODY[] {${length}}\r\n${message.raw}`);
          }
          this.#send(`* ${index + 1} FETCH (${parts.join(" ")})`);
        });
        return ok();
      }
      case "STORE": {
        if (!this.#selected) return no("Select a mailbox first");
        const [set = "", action = "", flags = ""] = rest;
        const names = flags.replace(/[()]/g, "").split(" ").filter(Boolean);
        const upper = action.toUpperCase();
        const highest = uid
          ? Math.max(0, ...messages.map((message) => message.uid))
          : messages.length;
        messages.forEach((message, index) => {
          if (!inSet(set, uid ? message.uid : index + 1, highest)) return;
          if (upper.startsWith("+")) names.forEach((flag) => message.flags.add(flag));
          else if (upper.startsWith("-")) names.forEach((flag) => message.flags.delete(flag));
          else message.flags = new Set(names);
          if (!upper.endsWith(".SILENT")) {
            this.#send(
              `* ${index + 1} FETCH (UID ${message.uid} FLAGS ${flagList(message.flags)})`,
            );
          }
        });
        return ok();
      }
      case "EXPUNGE":
        if (!this.#selected) return no("Select a mailbox first");
        for (const sequence of this.#mailbox.expunge()) this.#send(`* ${sequence} EXPUNGE`);
        return ok();
      case "CLOSE":
        this.#mailbox.expunge();
        this.#selected = false;
        return ok();
      case "LOGOUT":
        this.#send("* BYE fake IMAP logging out");
        ok();
        this.#socket.end();
        return;
      default:
        this.#send(`${tag} BAD Unknown command ${name}`);
    }
  }
}

export function createImapServer(mailbox: Mailbox): Server {
  return createServer((socket) => new Session(socket, mailbox));
}

type Response = { status: number; headers: Record<string, string>; body: string };

const json = (status: number, value: unknown): Response => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});

// The HTTP API next to it, for E2E tests and debugging: GET /messages lists the mails in the
// mailbox, POST /messages puts the request body in as a mail, DELETE /messages empties it.
export function route(mailbox: Mailbox, method: string, path: string, body: string): Response {
  if (path === "/health") return json(200, { status: "ok" });
  if (path !== "/messages") return json(404, { error: "not found" });
  if (method === "GET") return json(200, { messages: mailbox.list() });
  if (method === "POST") return json(201, { uid: mailbox.add(body) });
  if (method === "DELETE") {
    mailbox.clear();
    return json(200, { messages: [] });
  }
  return json(405, { error: "method not allowed" });
}

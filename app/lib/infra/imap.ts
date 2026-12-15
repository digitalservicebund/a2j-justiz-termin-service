import { ImapFlow } from "imapflow";

import { requireEnv } from "./env.ts";
import { requireSecret } from "./secrets.ts";

const TIMEOUT_MS = 10_000;

// A client for the mailbox the app sends from: the SMTP account, whose inbox receives the bounces
// of its mails. Same credentials as SMTP. Not connected yet.
export function createImapClient() {
  return new ImapFlow({
    host: requireEnv("IMAP_HOST"),
    port: Number.parseInt(requireEnv("IMAP_PORT"), 10),
    // TLS from the start on 993. Only the local mock lacks it; deployed environments leave this unset.
    secure: process.env.IMAP_TLS !== "false",
    auth: {
      user: requireSecret("smtp", "SMTP_USER"),
      pass: requireSecret("smtp", "SMTP_PASSWORD"),
    },
    // Its log would name addresses and subjects of the mails in the mailbox.
    logger: false,
    // The daily job reads the mailbox once and logs out; it never waits for new mail.
    disableAutoIdle: true,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
}

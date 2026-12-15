// A stand-in for the IONOS mailbox the app sends from, for development and E2E tests.
// docker-compose.yml runs it as the service `imap`. The daily job reads the bounces in it over IMAP
// (IMAP_PORT, no TLS, any login), and the HTTP API on HTTP_PORT puts mails in and shows what is left
// (see route() in fake-imap-core.ts). The mailbox lives in memory and is empty after a restart.
import { createServer } from "node:http";

import { log } from "../../app/lib/infra/logging.ts";
import { createImapServer, Mailbox, route } from "./fake-imap-core.ts";

const IMAP_PORT = Number.parseInt(process.env.IMAP_PORT ?? "1143", 10);
const HTTP_PORT = Number.parseInt(process.env.HTTP_PORT ?? "8080", 10);

const mailbox = new Mailbox();

const imap = createImapServer(mailbox).listen(IMAP_PORT, () =>
  log.info({ port: IMAP_PORT }, "fake IMAP: listening"),
);

const http = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk: Buffer) => chunks.push(chunk));
  request.on("end", () => {
    const { status, headers, body } = route(
      mailbox,
      request.method ?? "GET",
      new URL(request.url ?? "/", "http://localhost").pathname,
      Buffer.concat(chunks).toString("latin1"),
    );
    response.writeHead(status, headers).end(body);
  });
}).listen(HTTP_PORT, () => log.info({ port: HTTP_PORT }, "fake IMAP: HTTP API listening"));

// `docker compose down` sends SIGTERM, Ctrl+C sends SIGINT: stop right away.
function stop(signal: NodeJS.Signals) {
  log.info({ signal }, "fake IMAP: stopping");
  imap.close();
  http.close();
  process.exit(0);
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

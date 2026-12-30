import { log } from "~/lib/infra/logging";
import { createSmtpTransport } from "~/lib/infra/smtp";

import { throttle } from "./throttle";

// Connects and authenticates against the SMTP server without sending mail.
// Separate from /health, which backs the liveness probe.
async function checkSmtp(): Promise<Response> {
  try {
    const transport = createSmtpTransport();
    try {
      await transport.verify();
    } finally {
      transport.close();
    }
    return Response.json({ status: "ok" });
  } catch (error) {
    log.error({ err: error }, "SMTP health check failed");
    return Response.json({ status: "error" }, { status: 503 });
  }
}

// Runs at most once a second; requests in between get the last result (see throttle.ts).
export const loader = throttle(checkSmtp);

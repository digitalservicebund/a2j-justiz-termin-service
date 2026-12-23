import { createRequestHandler } from "@react-router/express";
import { RouterContextProvider } from "react-router";

import { settleErvInvitation } from "~/adapters/appointments/invitations.server";
import { settleErvReminder } from "~/adapters/appointments/response-deadline.server";
import { getDb } from "~/database/database";
import { trackAudit } from "~/lib/analytics/audit-events.server";
import { logPosthogStatus, shutdownPosthog } from "~/lib/analytics/track.server";
import { ervReplyHandler } from "~/lib/erv/erv-replies";
import { settleBackgroundTasks } from "~/lib/infra/background-tasks";
import { startErvVersand, stopErvVersand } from "~/lib/infra/erv-versand/erv-versand-connection";
import { log, onAudit } from "~/lib/infra/logging";
import { cspNonceContext } from "~/lib/web/csp-nonce";

onAudit(trackAudit);

export const app = createRequestHandler({
  build: () => import("virtual:react-router/server-build"),
  // The nonce the security headers in server.js put into the CSP, for entry.server.tsx.
  getLoadContext: (_req, res) => {
    const context = new RouterContextProvider();
    context.set(cspNonceContext, res.locals.cspNonce);
    return context;
  },
});

// The routes of the app, for the access log, which names the route of a request instead of its path.
export async function routeManifest() {
  return (await import("virtual:react-router/server-build")).routes;
}

// Work beside the requests, started once by server.js: settling ERV invitations and reminders with
// the replies of the Basisdienst: ERV Versand. The daily job sends reminders without consuming
// replies, so they come here too. It reconnects by itself, so a broker that is down does not stop
// the server.
export function startBackgroundWork(): void {
  logPosthogStatus();
  startErvVersand(
    ervReplyHandler(
      async (correlationId, settlement) =>
        (await settleErvInvitation(getDb(), correlationId, settlement)) ||
        settleErvReminder(getDb(), correlationId, settlement),
    ),
  );
}

// Closes the connections the app holds, when server.js shuts down: the ERV Versand's and the
// database pool. Requests in flight have finished by then; work they started in the background,
// such as sending a magic link, gets a while longer. PostHog comes after that work, which can still
// record events. server.js cannot shut PostHog down itself: it has its own copy of the modules.
export async function closeConnections(): Promise<void> {
  const unfinished = await settleBackgroundTasks();
  if (unfinished > 0) {
    log.error({ unfinished }, "background tasks cut off by the shutdown");
  }
  await shutdownPosthog();
  await stopErvVersand();
  await getDb().destroy();
}

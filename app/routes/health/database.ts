import { sql } from "kysely";

import { getDb } from "~/database/database";
import { log } from "~/lib/infra/logging";

import { throttle } from "./throttle";

// For Gatus, not for Kubernetes: the liveness and readiness probes must not depend on the
// database, or an outage would restart or take out every pod.
async function checkDatabase(): Promise<Response> {
  try {
    const { rows } = await sql<{ now: Date }>`select now()`.execute(getDb());
    return Response.json({ status: "ok", databaseTime: rows[0].now });
  } catch (error) {
    log.error({ err: error }, "database health check failed");
    return Response.json({ status: "error" }, { status: 503 });
  }
}

// Runs at most once a second; requests in between get the last result (see throttle.ts).
export const loader = throttle(checkDatabase);

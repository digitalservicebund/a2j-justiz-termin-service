import type { Kysely } from "kysely";

import type { Database } from "../database/types.ts";
import type { ErvVersandClient } from "../lib/infra/erv-versand/erv-versand-client.ts";
import { log } from "../lib/infra/logging.ts";

// What every task of the daily job gets: the database, the time of the run, and a client for the
// Basisdienst: ERV Versand, which connects the first time a task asks for it.
export type DailyContext = {
  db: Kysely<Database>;
  now: Temporal.Instant;
  ervClient: () => Promise<ErvVersandClient>;
};

// One task of the daily job. It returns how many of its messages failed; a task that throws counts
// as failed as a whole.
export type DailyTask = {
  name: string;
  run: (context: DailyContext) => Promise<{ failures: number }>;
};

// Runs the tasks one after another. A task that fails does not stop the next one. Returns whether
// every task ran and every message went out, so the job can exit with an error otherwise and the
// failed run shows in Kubernetes. Logs name the task and counts only.
export async function runDailyTasks(
  tasks: readonly DailyTask[],
  context: DailyContext,
): Promise<boolean> {
  let ok = true;
  for (const task of tasks) {
    const startedAt = performance.now();
    log.info({ task: task.name }, "Daily task started");
    try {
      const { failures } = await task.run(context);
      const durationMs = Math.round(performance.now() - startedAt);
      if (failures > 0) {
        ok = false;
        log.error({ task: task.name, failures, durationMs }, "Daily task finished with failures");
      } else {
        log.info({ task: task.name, durationMs }, "Daily task finished");
      }
    } catch (error) {
      ok = false;
      log.error(
        { err: error, task: task.name, durationMs: Math.round(performance.now() - startedAt) },
        "Daily task failed",
      );
    }
  }
  return ok;
}

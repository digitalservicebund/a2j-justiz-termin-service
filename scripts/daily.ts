// The daily job: run by the CronJob jts-daily every morning at 06:00 Berlin time (see the infra
// repository), and locally with `pnpm job:daily`. It is built with the server into
// build/server/daily.js (see vite.config.ts), because the e-mails and PDFs it sends import their
// logo and fonts through Vite.
//
// It runs every task in DAILY_TASKS once and exits with 1 if any task or message failed, so the
// failed run shows in Kubernetes. Running it again is safe: each task claims what it sends.
import { getDb } from "../app/database/database.ts";
import { runDailyTasks, type DailyTask } from "../app/jobs/daily.ts";
import { deliveryFailuresTask } from "../app/jobs/delivery-failures.ts";
import { emailBouncesTask } from "../app/jobs/email-bounces.ts";
import { responseDeadlineTask } from "../app/jobs/response-deadline.ts";
import { trackAudit } from "../app/lib/analytics/audit-events.server.ts";
import { shutdownPosthog } from "../app/lib/analytics/track.server.ts";
import { openErvVersandSender } from "../app/lib/infra/erv-versand/erv-versand-connection.ts";
import { log, onAudit } from "../app/lib/infra/logging.ts";
import { flushSentry, startJobMonitor, startSentry } from "../app/lib/infra/sentry.ts";

onAudit(trackAudit);
// Errors go to Sentry, if it is configured, and its Cron Monitor warns when a run fails or none
// starts. The schedule is the CronJob's in the infra repository.
startSentry();
const monitor = startJobMonitor("jts-daily", "0 6 * * *", "Europe/Berlin");

// Add a task here. The bounces come first, so a guest whose invitation bounced gets no reminder.
// The judge hears about failures last, so the bounces of this run are among them.
const DAILY_TASKS: readonly DailyTask[] = [
  emailBouncesTask,
  responseDeadlineTask,
  deliveryFailuresTask,
];

// Connected only if a task sends through the ERV.
let ervSender: ReturnType<typeof openErvVersandSender> | undefined;

// A task's own failures are logged by runDailyTasks. This catches what fails around them.
const ok = await runDailyTasks(DAILY_TASKS, {
  db: getDb(),
  now: Temporal.Now.instant(),
  ervClient: async () => (await (ervSender ??= openErvVersandSender())).client,
}).catch((error: unknown) => {
  log.fatal({ err: error }, "daily job failed");
  return false;
});
monitor.finish(ok);

// Sends the events that are still waiting, which the end of the process would discard.
await shutdownPosthog();
await ervSender?.then(({ close }) => close()).catch(() => {});
await getDb().destroy();
await flushSentry();
process.exitCode = ok ? 0 : 1;

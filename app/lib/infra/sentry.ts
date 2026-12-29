import * as Sentry from "@sentry/react-router";

import { withoutSensitiveKeys } from "./redact.ts";
import {
  DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
  type SentryConfig,
} from "./sentry-events.ts";

// Sentry in the server and the daily job (ADR 18). It stays off without PUBLIC_SENTRY_DSN, which is
// the normal state for local development and tests. Imported by server.js, which Node runs without
// Vite: relative imports with their extension only.

// Null switches Sentry off. The release is the commit the image was built from (Dockerfile).
export function getSentryConfig(env: NodeJS.ProcessEnv = process.env): SentryConfig | null {
  const dsn = env.PUBLIC_SENTRY_DSN;
  if (!dsn || !URL.canParse(dsn)) return null;
  const release = env.COMMIT_SHA && env.COMMIT_SHA !== "unknown" ? env.COMMIT_SHA : undefined;
  return { dsn, environment: env.DEPLOYMENT_ENVIRONMENT || "unknown", release };
}

// Uncaught exceptions and unhandled rejections are logged as fatal by server.js and the daily job,
// and so reach Sentry through the log line (reportLogLine). Sentry's own handlers would report them
// a second time.
const UNCAUGHT_HANDLERS = new Set(["OnUncaughtException", "OnUnhandledRejection"]);

// Starts Sentry if it is configured. Returns whether it did.
export function startSentry(config = getSentryConfig()): boolean {
  if (!config || Sentry.isInitialized()) return Boolean(config);
  Sentry.init({
    ...config,
    dataCollection: DATA_COLLECTION,
    // No tracing (ADR 18): without a sample rate the SDK records no spans.
    integrations: (defaults) => defaults.filter(({ name }) => !UNCAUGHT_HANDLERS.has(name)),
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
  return true;
}

// Sends what is still waiting, before the process exits.
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  await Sentry.flush(timeoutMs);
}

const PINO_FATAL = 60;

// A log line at error level or above, as pino's logMethod hook passes its arguments: an object of
// fields or an error first, then the message. The error becomes the exception of the event, the
// other fields (ids only, by the rules of our logs) its extras. Does nothing while Sentry is off.
export function reportLogLine(level: number, args: unknown[], requestId?: string): void {
  if (!Sentry.isInitialized()) return;
  const [first, ...rest] = args;
  const message = [first, ...rest].find((arg): arg is string => typeof arg === "string");
  const fields =
    first instanceof Error || first === null || typeof first !== "object"
      ? {}
      : (first as Record<string, unknown>);
  const error = first instanceof Error ? first : fields.err;
  const { err: _err, ...extra } = withoutSensitiveKeys(fields);
  const context = {
    level: level >= PINO_FATAL ? ("fatal" as const) : ("error" as const),
    extra: { ...extra, ...(message ? { logMessage: message } : {}) },
    tags: requestId ? { requestId } : {},
  };
  if (error instanceof Error) Sentry.captureException(error, context);
  else Sentry.captureMessage(message ?? "error without a message", context);
}

// The Cron Monitor of a job: Sentry warns when a run fails, or when none starts on schedule.
// The schedule must match the CronJob in the infra repository.
export type JobMonitor = { finish: (ok: boolean) => void };

export function startJobMonitor(slug: string, crontab: string, timezone: string): JobMonitor {
  if (!Sentry.isInitialized()) return { finish: () => {} };
  const checkInId = Sentry.captureCheckIn(
    { monitorSlug: slug, status: "in_progress" },
    { schedule: { type: "crontab", value: crontab }, timezone, checkinMargin: 30, maxRuntime: 60 },
  );
  return {
    finish: (ok) =>
      Sentry.captureCheckIn({ checkInId, monitorSlug: slug, status: ok ? "ok" : "error" }),
  };
}

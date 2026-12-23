import type { TerminusOptions } from "@godaddy/terminus";
import type { Logger } from "pino";

import { BASE_PATH } from "../web/base-path.ts";
import { log } from "./logging.ts";

// Kubernetes' readiness probe. 200 while the pod takes requests, 503 from the moment it is told to
// stop. Unlike /health (the liveness probe) it is answered by terminus, before Express.
export const READINESS_PATH = `${BASE_PATH}/health/ready`;

// After SIGTERM the pod keeps serving this long, with readiness at 503, so that Kubernetes and
// Traefik stop sending it new requests before it stops taking them.
export const SHUTDOWN_DELAY_MS = 5_000;
// Then requests in flight get this long to finish.
export const DRAIN_TIMEOUT_MS = 25_000;

export type ShutdownOptions = {
  // Closes what the app holds; runs once no request is in flight any more.
  closeConnections: () => Promise<void>;
  // SHUTDOWN_DELAY_MS, or 0 in development, where Ctrl-C should not wait.
  delayMs: number;
  signals?: string[];
  drainTimeoutMs?: number;
  logger?: Logger;
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

// How server.js shuts down on SIGTERM (Kubernetes) or Ctrl-C: readiness turns 503 at once, the pod
// keeps serving for `delayMs`, stops taking connections, lets requests in flight finish (at most
// `drainTimeoutMs`), closes the app's connections and exits with 0. Exits with 1 if closing fails.
// The infra repo's terminationGracePeriodSeconds leaves room for all of it.
export function shutdownOptions({
  closeConnections,
  delayMs,
  signals = ["SIGTERM", "SIGINT"],
  drainTimeoutMs = DRAIN_TIMEOUT_MS,
  logger = log,
}: ShutdownOptions): TerminusOptions {
  return {
    signals,
    timeout: drainTimeoutMs,
    useExit0: true,
    // Terminus answers 503 here as soon as the signal arrives, before beforeShutdown.
    healthChecks: { verbatim: true, [READINESS_PATH]: async () => ({}) },
    beforeShutdown: async () => {
      logger.info({ delayMs }, "shutting down");
      await wait(delayMs);
    },
    onSignal: () => closeConnections(),
    onShutdown: async () => logger.info("shutdown complete"),
    logger: (message, error) => logger.error({ err: error }, message),
  };
}

import { log } from "./logging.ts";

// Work that a request starts but does not wait for, such as sending the magic link. The server
// waits for it when it shuts down (closeConnections in app.ts), so a redeploy does not cut it off.
const pending = new Set<Promise<void>>();

// How long the shutdown waits for that work: within terminus' 25 s and Kubernetes' 30 s.
export const SHUTDOWN_WAIT_MS = 20_000;

// Runs the task without waiting for it. A failure is logged, as nobody else is there to see it.
export function runInBackground(task: () => Promise<void>, failure: string): void {
  const tracked: Promise<void> = task()
    .catch((error: unknown) => log.error({ err: error }, failure))
    .finally(() => pending.delete(tracked));
  pending.add(tracked);
}

// Waits until the work started so far is done, at most timeoutMs. Returns how much is unfinished.
export async function settleBackgroundTasks(timeoutMs = SHUTDOWN_WAIT_MS): Promise<number> {
  if (pending.size === 0) return 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([Promise.allSettled([...pending]), timeout]);
  clearTimeout(timer);
  return pending.size;
}

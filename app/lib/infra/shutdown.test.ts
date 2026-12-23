// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { createTerminus } from "@godaddy/terminus";
import type { Logger } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DRAIN_TIMEOUT_MS,
  READINESS_PATH,
  SHUTDOWN_DELAY_MS,
  shutdownOptions,
} from "./shutdown.ts";

// Emitted on `process` in place of SIGTERM, which would reach the test runner too.
const SIGNAL = "jts-test-shutdown";

let server: Server | undefined;
afterEach(() => {
  server?.close();
  process.removeAllListeners(SIGNAL);
  vi.restoreAllMocks();
});

// A server like server.js: every other path answers 200 "app", after `appDelayMs`.
async function start({ delayMs, appDelayMs = 0 }: { delayMs: number; appDelayMs?: number }) {
  const closeConnections = vi.fn(async () => {});
  const logger = { info: vi.fn(), error: vi.fn() } as unknown as Logger;
  const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
  server = createServer((_req, res) => {
    setTimeout(() => res.end("app"), appDelayMs);
  });
  createTerminus(
    server,
    shutdownOptions({
      closeConnections,
      delayMs,
      signals: [SIGNAL],
      drainTimeoutMs: 1_000,
      logger,
    }),
  );
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, closeConnections, exit };
}

describe("shutdown", () => {
  it("answers readiness with 200 while running, and leaves other paths to the app", async () => {
    const { base } = await start({ delayMs: 0 });
    const ready = await fetch(`${base}${READINESS_PATH}`);
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: "ok" });
    expect(await (await fetch(`${base}/verhandlungstermin-finder/health`)).text()).toBe("app");
  });

  it("turns readiness to 503 at once on the signal, but keeps serving during the delay", async () => {
    const { base, closeConnections } = await start({ delayMs: 300 });
    process.emit(SIGNAL as NodeJS.Signals);

    expect((await fetch(`${base}${READINESS_PATH}`)).status).toBe(503);
    expect(await (await fetch(`${base}/anything`)).text()).toBe("app");
    expect(closeConnections).not.toHaveBeenCalled();
  });

  it("lets a request in flight finish, then closes the connections and exits with 0", async () => {
    const { base, closeConnections, exit } = await start({ delayMs: 50, appDelayMs: 200 });
    const inFlight = fetch(`${base}/slow`);
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.emit(SIGNAL as NodeJS.Signals);

    expect(await (await inFlight).text()).toBe("app");
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    expect(closeConnections).toHaveBeenCalledOnce();
  });

  it("fits into Kubernetes' grace period of 60 s with the 20 s for background tasks", () => {
    expect(SHUTDOWN_DELAY_MS + DRAIN_TIMEOUT_MS + 20_000).toBeLessThan(60_000);
  });
});

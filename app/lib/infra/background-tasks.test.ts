// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { runInBackground, settleBackgroundTasks } from "./background-tasks.ts";
import { log } from "./logging.ts";

vi.mock("./logging.ts", async () => (await import("~tests/logging")).loggingMock());

describe("background tasks", () => {
  beforeEach(() => vi.clearAllMocks());

  it("has nothing to wait for when nothing was started", async () => {
    expect(await settleBackgroundTasks(10)).toBe(0);
  });

  it("waits for work that is still running", async () => {
    const gate: { open?: () => void } = {};
    let done = false;
    runInBackground(async () => {
      await new Promise<void>((resolve) => {
        gate.open = resolve;
      });
      done = true;
    }, "task failed");
    const settled = settleBackgroundTasks(1000);
    expect(done).toBe(false);
    gate.open!();
    expect(await settled).toBe(0);
    expect(done).toBe(true);
  });

  it("gives up after the timeout and says how much is unfinished", async () => {
    const gate: { open?: () => void } = {};
    runInBackground(
      () =>
        new Promise<void>((resolve) => {
          gate.open = resolve;
        }),
      "task failed",
    );
    expect(await settleBackgroundTasks(10)).toBe(1);
    gate.open!();
    expect(await settleBackgroundTasks(1000)).toBe(0);
  });

  it("logs a failure instead of letting it go unhandled", async () => {
    runInBackground(() => Promise.reject(new Error("SMTP unavailable")), "magic link not sent");
    expect(await settleBackgroundTasks(1000)).toBe(0);
    expect(log.error).toHaveBeenCalledWith({ err: expect.any(Error) }, "magic link not sent");
  });
});

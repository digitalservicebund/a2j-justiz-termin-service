// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { log } from "../lib/infra/logging.ts";
import { runDailyTasks, type DailyContext, type DailyTask } from "./daily.ts";

vi.mock("../lib/infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const context = {
  db: {},
  now: Temporal.Instant.from("2026-11-30T05:00:00Z"),
  ervClient: vi.fn(),
} as unknown as DailyContext;

const task = (name: string, run: DailyTask["run"]): DailyTask => ({ name, run });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("runDailyTasks", () => {
  it("runs every task in order with the context", async () => {
    const order: string[] = [];
    const first = vi.fn(async () => {
      order.push("first");
      return { failures: 0 };
    });
    const second = vi.fn(async () => {
      order.push("second");
      return { failures: 0 };
    });

    await runDailyTasks([task("first", first), task("second", second)], context);

    expect(order).toEqual(["first", "second"]);
    expect(first).toHaveBeenCalledWith(context);
    expect(second).toHaveBeenCalledWith(context);
  });

  it("returns true when every task ran without failures", async () => {
    expect(await runDailyTasks([task("a", async () => ({ failures: 0 }))], context)).toBe(true);
  });

  it("returns true without tasks", async () => {
    expect(await runDailyTasks([], context)).toBe(true);
  });

  it("returns false when a task reports failures, and still runs the next", async () => {
    const next = vi.fn(async () => ({ failures: 0 }));

    const ok = await runDailyTasks(
      [task("a", async () => ({ failures: 2 })), task("b", next)],
      context,
    );

    expect(ok).toBe(false);
    expect(next).toHaveBeenCalledOnce();
  });

  it("does not stop at a task that throws, and returns false", async () => {
    const next = vi.fn(async () => ({ failures: 0 }));

    const ok = await runDailyTasks(
      [
        task("a", async () => {
          throw new Error("db down");
        }),
        task("b", next),
      ],
      context,
    );

    expect(ok).toBe(false);
    expect(next).toHaveBeenCalledOnce();
  });

  it("stays false when a later task succeeds", async () => {
    const ok = await runDailyTasks(
      [task("a", async () => ({ failures: 1 })), task("b", async () => ({ failures: 0 }))],
      context,
    );

    expect(ok).toBe(false);
  });

  it("logs the start and the end of a task by name", async () => {
    await runDailyTasks([task("a", async () => ({ failures: 0 }))], context);

    expect(log.info).toHaveBeenCalledWith({ task: "a" }, "Daily task started");
    expect(log.info).toHaveBeenCalledWith(
      { task: "a", durationMs: expect.any(Number) },
      "Daily task finished",
    );
    expect(log.error).not.toHaveBeenCalled();
  });

  it("logs the failures of a task as an error with their count", async () => {
    await runDailyTasks([task("a", async () => ({ failures: 3 }))], context);

    expect(log.error).toHaveBeenCalledWith(
      { task: "a", failures: 3, durationMs: expect.any(Number) },
      "Daily task finished with failures",
    );
  });

  it("logs a task that throws with the error", async () => {
    const broken = new Error("db down");

    await runDailyTasks(
      [
        task("a", async () => {
          throw broken;
        }),
      ],
      context,
    );

    expect(log.error).toHaveBeenCalledWith(
      { err: broken, task: "a", durationMs: expect.any(Number) },
      "Daily task failed",
    );
  });
});

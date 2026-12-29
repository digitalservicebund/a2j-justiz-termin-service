// @vitest-environment node
import * as Sentry from "@sentry/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSentryConfig, reportLogLine, startJobMonitor, startSentry } from "./sentry.ts";

vi.mock("@sentry/react-router", () => ({
  init: vi.fn(),
  isInitialized: vi.fn(() => true),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  captureCheckIn: vi.fn(() => "check-in-1"),
  flush: vi.fn(),
}));

const DSN = "https://key@o1.ingest.example.com/42";

beforeEach(() => vi.mocked(Sentry.isInitialized).mockReturnValue(true));
afterEach(() => vi.clearAllMocks());

describe("getSentryConfig", () => {
  it("is off without a DSN", () => {
    expect(getSentryConfig({})).toBeNull();
    expect(getSentryConfig({ PUBLIC_SENTRY_DSN: "" })).toBeNull();
  });

  it("names the environment and the commit of the image as the release", () => {
    expect(
      getSentryConfig({
        PUBLIC_SENTRY_DSN: DSN,
        DEPLOYMENT_ENVIRONMENT: "staging",
        COMMIT_SHA: "abc123",
      }),
    ).toEqual({ dsn: DSN, environment: "staging", release: "abc123" });
  });

  it("leaves out the release of an image built without a commit", () => {
    expect(getSentryConfig({ PUBLIC_SENTRY_DSN: DSN, COMMIT_SHA: "unknown" })?.release).toBe(
      undefined,
    );
  });
});

describe("startSentry", () => {
  it("does nothing without a configuration", () => {
    vi.mocked(Sentry.isInitialized).mockReturnValue(false);

    expect(startSentry(null)).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("leaves uncaught errors to the fatal log line, so they are not reported twice", () => {
    vi.mocked(Sentry.isInitialized).mockReturnValue(false);

    startSentry({ dsn: DSN, environment: "staging", release: undefined });

    const options = vi.mocked(Sentry.init).mock.calls[0]![0] as {
      integrations: (defaults: Array<{ name: string }>) => Array<{ name: string }>;
      dataCollection: Record<string, unknown>;
    };
    const kept = options.integrations([
      { name: "OnUncaughtException" },
      { name: "OnUnhandledRejection" },
      { name: "Http" },
    ]);
    expect(kept.map(({ name }) => name)).toEqual(["Http"]);
    expect(options.dataCollection).toMatchObject({ userInfo: false, cookies: false });
  });
});

describe("reportLogLine", () => {
  it("reports the error of the line, with its other fields and the request id", () => {
    const error = new Error("database down");

    reportLogLine(
      50,
      [{ err: error, appointmentId: "a1", email: "person.a@example.com" }, "save failed"],
      "r1",
    );

    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      level: "error",
      extra: { appointmentId: "a1", logMessage: "save failed" },
      tags: { requestId: "r1" },
    });
  });

  it("reports fatal lines as fatal", () => {
    const error = new Error("crash");

    reportLogLine(60, [{ err: error }, "uncaught exception"]);

    expect(Sentry.captureException).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ level: "fatal" }),
    );
  });

  it("reports an error passed instead of fields", () => {
    const error = new Error("direct");

    reportLogLine(50, [error, "failed"]);

    expect(Sentry.captureException).toHaveBeenCalledWith(error, expect.anything());
  });

  it("reports a line without an error as a message", () => {
    reportLogLine(50, [{ count: 3 }, "too many retries"]);

    expect(Sentry.captureMessage).toHaveBeenCalledWith("too many retries", {
      level: "error",
      extra: { count: 3, logMessage: "too many retries" },
      tags: {},
    });
  });

  it("does nothing while Sentry is off", () => {
    vi.mocked(Sentry.isInitialized).mockReturnValue(false);

    reportLogLine(50, [{ err: new Error("x") }, "failed"]);

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});

describe("startJobMonitor", () => {
  it("checks in when the job starts, and reports how it ended", () => {
    const monitor = startJobMonitor("jts-daily", "0 6 * * *", "Europe/Berlin");
    monitor.finish(false);

    expect(Sentry.captureCheckIn).toHaveBeenNthCalledWith(
      1,
      { monitorSlug: "jts-daily", status: "in_progress" },
      expect.objectContaining({
        schedule: { type: "crontab", value: "0 6 * * *" },
        timezone: "Europe/Berlin",
      }),
    );
    expect(Sentry.captureCheckIn).toHaveBeenNthCalledWith(2, {
      checkInId: "check-in-1",
      monitorSlug: "jts-daily",
      status: "error",
    });
  });

  it("does nothing while Sentry is off", () => {
    vi.mocked(Sentry.isInitialized).mockReturnValue(false);

    startJobMonitor("jts-daily", "0 6 * * *", "Europe/Berlin").finish(true);

    expect(Sentry.captureCheckIn).not.toHaveBeenCalled();
  });
});

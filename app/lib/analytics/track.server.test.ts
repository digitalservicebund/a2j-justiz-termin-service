// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsCookies } from "~tests/analytics";

import type { log } from "../infra/logging.ts";
import { BASE_PATH } from "../web/base-path.ts";

const posthog = vi.hoisted(() => ({
  create: vi.fn(),
  capture: vi.fn(),
  on: vi.fn(),
  shutdown: vi.fn(),
}));
vi.mock("posthog-node", () => ({
  PostHog: class {
    capture = posthog.capture;
    on = posthog.on;
    shutdown = posthog.shutdown;
    constructor(...args: unknown[]) {
      posthog.create(...args);
    }
  },
}));
vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

// Each test starts like a new server, without a PostHog client.
async function startServer() {
  vi.resetModules();
  const { track, shutdownPosthog, logPosthogStatus } = await import("./track.server.ts");
  const { analyticsMiddleware } = await import("./request-context.server.ts");

  // Runs the code inside a request to a page with a token in its URL.
  async function duringRequest(cookie: string, run: () => void) {
    const request = new Request(`http://localhost:3000${BASE_PATH}/anfrage/secret-token`, {
      headers: { Cookie: cookie },
    });
    await analyticsMiddleware({ request, pattern: "anfrage/:token" }, async () => {
      run();
      return new Response();
    });
  }

  return { track, shutdownPosthog, logPosthogStatus, duringRequest };
}

const sentEvent = () => posthog.capture.mock.calls[0]?.[0];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BASE_URL", "http://localhost:3000");
  vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phc_test");
  vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "https://posthog.example.com");
  vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "staging");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("track without configuration", () => {
  it("does nothing without a key", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", undefined);
    const { track } = await startServer();
    track("something happened");
    expect(posthog.create).not.toHaveBeenCalled();
  });

  it("does nothing without a host", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", undefined);
    const { track } = await startServer();
    track("something happened");
    expect(posthog.create).not.toHaveBeenCalled();
  });
});

describe("track", () => {
  it("sends the event with its properties", async () => {
    const { track } = await startServer();
    track("something happened", { count: 2 });
    expect(sentEvent()).toMatchObject({ event: "something happened", properties: { count: 2 } });
  });

  it("marks the event as coming from this application", async () => {
    const { track } = await startServer();
    track("something happened");
    expect(sentEvent().properties.app).toBe("jts");
  });

  it("creates only one client", async () => {
    const { track } = await startServer();
    track("first");
    track("second");
    expect(posthog.create).toHaveBeenCalledOnce();
  });

  it("sends the route pattern as the page", async () => {
    const { track, duringRequest } = await startServer();
    await duringRequest("", () => track("something happened"));
    expect(sentEvent().properties.$current_url).toBe(`${BASE_PATH}/anfrage/:token`);
  });

  it("removes a token from a property that holds a URL by mistake", async () => {
    const { track } = await startServer();
    track("something happened", { link: `${BASE_PATH}/anfrage/secret-token` });
    expect(sentEvent().properties.link).toBe(`${BASE_PATH}/anfrage/:token`);
  });
});

describe("the id of an event", () => {
  it("is the browser's with consent", async () => {
    const { track, duringRequest } = await startServer();
    const cookies = await analyticsCookies(true, "browser-1");
    await duringRequest(cookies, () => track("something happened"));
    expect(sentEvent().distinctId).toBe("browser-1");
  });

  it("is the shared one without consent", async () => {
    const { track, duringRequest } = await startServer();
    const cookies = await analyticsCookies(false, "browser-1");
    await duringRequest(cookies, () => track("something happened"));
    expect(sentEvent().distinctId).toBe("jts-staging");
  });

  it("is the shared one with useSharedId, even with consent", async () => {
    const { track, duringRequest } = await startServer();
    const cookies = await analyticsCookies(true, "browser-1");
    await duringRequest(cookies, () => track("something happened", {}, { useSharedId: true }));
    expect(sentEvent().distinctId).toBe("jts-staging");
  });

  it("is the shared one outside of a request", async () => {
    const { track } = await startServer();
    track("something happened");
    expect(sentEvent().distinctId).toBe("jts-staging");
  });

  it("creates no person profile when it is shared", async () => {
    const { track } = await startServer();
    track("something happened");
    expect(sentEvent().properties.$process_person_profile).toBe(false);
  });
});

describe("a failing PostHog", () => {
  it("does not break the caller when the event cannot be captured", async () => {
    posthog.capture.mockImplementation(() => {
      throw new Error("boom");
    });
    const { track } = await startServer();
    expect(() => track("something happened")).not.toThrow();
  });

  it("does not break the caller when the client cannot be created", async () => {
    posthog.create.mockImplementation(() => {
      throw new Error("boom");
    });
    const { track } = await startServer();
    expect(() => track("something happened")).not.toThrow();
  });

  it("does not stop the shutdown", async () => {
    posthog.shutdown.mockRejectedValue(new Error("boom"));
    const { track, shutdownPosthog } = await startServer();
    track("something happened");
    await expect(shutdownPosthog()).resolves.toBeUndefined();
  });
});

describe("shutdownPosthog", () => {
  it("gives PostHog two seconds to send what is left", async () => {
    const { track, shutdownPosthog } = await startServer();
    track("something happened");
    await shutdownPosthog();
    expect(posthog.shutdown).toHaveBeenCalledWith(2_000);
  });

  it("does nothing when no event was sent", async () => {
    const { shutdownPosthog } = await startServer();
    await shutdownPosthog();
    expect(posthog.create).not.toHaveBeenCalled();
  });
});

// The modules are loaded again for each test, and the mocked logger with them.
async function currentLog(): Promise<typeof log> {
  return (await import("../infra/logging.ts")).log;
}

describe("the log line at the start", () => {
  it("names the host when PostHog is on", async () => {
    (await startServer()).logPosthogStatus();
    expect((await currentLog()).info).toHaveBeenCalledWith(
      { host: "https://posthog.example.com" },
      expect.any(String),
    );
  });

  it("names the missing key", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "");
    (await startServer()).logPosthogStatus();
    expect((await currentLog()).info).toHaveBeenCalledWith(
      { reason: expect.stringContaining("PUBLIC_POSTHOG_API_KEY") },
      expect.any(String),
    );
  });

  it("names the missing host", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "");
    (await startServer()).logPosthogStatus();
    expect((await currentLog()).info).toHaveBeenCalledWith(
      { reason: expect.stringContaining("PUBLIC_POSTHOG_API_HOST") },
      expect.any(String),
    );
  });

  it("warns about a key of another kind", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phx_secret");
    (await startServer()).logPosthogStatus();
    expect((await currentLog()).warn).toHaveBeenCalledOnce();
  });

  it("never contains the key", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phx_secret");
    (await startServer()).logPosthogStatus();
    const { allLogged } = await import("~tests/logging");
    expect(allLogged(await currentLog())).not.toContain("phx_secret");
  });
});

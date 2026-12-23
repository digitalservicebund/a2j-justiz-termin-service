// @vitest-environment node
import { gunzipSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsCookies } from "~tests/analytics";

import { BASE_PATH } from "../web/base-path.ts";

// Runs the real posthog-node with a fake network, from logAudit() to the request to PostHog. An
// update of the SDK that sends more than before has to fail here.

// What the requests to PostHog said, in plain text. The SDK compresses them.
const sent: string[] = [];

async function recordRequest(url: unknown, init?: RequestInit): Promise<Response> {
  const body = Buffer.from(await new Response(init?.body).arrayBuffer());
  const gzipped = body[0] === 0x1f && body[1] === 0x8b;
  sent.push(`${String(url)} ${(gzipped ? gunzipSync(body) : body).toString()}`);
  return Response.json({});
}

// Each test starts like a new server, with a PostHog client of its own. It is wired as in app/app.ts.
async function startServer() {
  vi.resetModules();
  const { logAudit, onAudit } = await import("../infra/logging.ts");
  const { trackAudit } = await import("./audit-events.server.ts");
  const { analyticsMiddleware } = await import("./request-context.server.ts");
  const { shutdownPosthog } = await import("./track.server.ts");
  onAudit(trackAudit);

  // A request to a page with a token in its URL, which records an audit event with ids.
  async function answerSurvey(): Promise<string> {
    const url = `http://localhost:3000${BASE_PATH}/anfrage/secret-token?teilnehmer=secret-id`;
    const headers = {
      Cookie: await analyticsCookies(false, "secret-browser"),
      "User-Agent": "secret-agent",
      "X-Forwarded-For": "192.0.2.1",
    };
    const request = new Request(url, { headers });
    const response = await analyticsMiddleware({ request, pattern: "anfrage/:token" }, async () => {
      logAudit("participant.answered", { actorId: "secret-id", participantId: "secret-id" });
      return new Response("answered");
    });
    return response.text();
  }

  return { answerSurvey, shutdownPosthog };
}

beforeEach(() => {
  sent.length = 0;
  vi.stubEnv("BASE_URL", "http://localhost:3000");
  vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phc_test");
  vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "https://posthog.example.com");
  vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "staging");
  vi.stubGlobal("fetch", vi.fn(recordRequest));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("an audit event during a request", () => {
  it("arrives at PostHog with the route pattern under the shared id", async () => {
    const { answerSurvey, shutdownPosthog } = await startServer();
    await answerSurvey();
    await shutdownPosthog();

    const text = sent.join("\n");
    expect(text).toContain("https://posthog.example.com/");
    expect(text).toContain('"event":"participant.answered"');
    expect(text).toContain('"distinct_id":"jts-staging"');
    expect(text).toContain(`"$current_url":"${BASE_PATH}/anfrage/:token"`);
  });

  it("sends no token, id, user agent or IP address", async () => {
    const { answerSurvey, shutdownPosthog } = await startServer();
    await answerSurvey();
    await shutdownPosthog();

    const text = sent.join("\n");
    expect(text).toContain("participant.answered");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("192.0.2.1");
  });

  it("contacts nobody without a configuration", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", undefined);
    const { answerSurvey, shutdownPosthog } = await startServer();

    expect(await answerSurvey()).toBe("answered");
    await shutdownPosthog();

    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("when PostHog does not work", () => {
  // The SDK reports a failed request on the console as well.
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("answers the request although PostHog never replies", async () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    const { answerSurvey } = await startServer();
    expect(await answerSurvey()).toBe("answered");
  });

  it("ends the shutdown although PostHog never replies", async () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    const { answerSurvey, shutdownPosthog } = await startServer();
    await answerSurvey();
    await expect(shutdownPosthog(50)).resolves.toBeUndefined();
  });

  it("ends the shutdown although PostHog cannot be reached", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));
    const { answerSurvey, shutdownPosthog } = await startServer();
    await answerSurvey();
    await expect(shutdownPosthog(50)).resolves.toBeUndefined();
  });
});

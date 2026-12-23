// @vitest-environment node
import { createStaticHandler, RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsCookies } from "~tests/analytics";

import { BASE_PATH } from "../web/base-path.ts";
import { consentCookieHeader } from "./consent.server.ts";
import { analyticsMiddleware, getAnalyticsContext } from "./request-context.server.ts";

// Sends a request through React Router, with the middleware on the root route as in the app, and
// gives the context that the route's loader sees.
async function contextOf(path: string, cookie = "") {
  let context: ReturnType<typeof getAnalyticsContext>;
  const loader = () => {
    context = getAnalyticsContext();
    return new Response();
  };
  const root = {
    path: "",
    middleware: [analyticsMiddleware as never],
    children: [
      { id: "start", index: true, loader },
      { id: "overview", path: "overview", loader },
      { id: "survey", path: "anfrage/:token", loader },
    ],
  };
  const { queryRoute } = createStaticHandler([root], { basename: `${BASE_PATH}/` });
  const request = new Request(`http://localhost:3000${BASE_PATH}${path}`, {
    headers: { Cookie: cookie },
  });
  await queryRoute(request, {
    requestContext: new RouterContextProvider(),
    generateMiddlewareResponse: (query) => query(request),
  });
  return context;
}

beforeEach(() => {
  vi.stubEnv("BASE_URL", "http://localhost:3000");
  vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phc_test");
  vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "https://posthog.example.com");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the page", () => {
  it("is the route pattern, without the token and the query", async () => {
    const context = await contextOf("/anfrage/secret-token?teilnehmer=secret-id");
    expect(context?.page).toBe(`${BASE_PATH}/anfrage/:token`);
  });

  it("is the base path with a slash for the start page", async () => {
    // "?index" picks the start page instead of the root route.
    const context = await contextOf("/?index");
    expect(context?.page).toBe(`${BASE_PATH}/`);
  });
});

describe("the browser id", () => {
  it("comes from PostHog's cookie with consent", async () => {
    const context = await contextOf("/overview", await analyticsCookies(true, "browser-1"));
    expect(context?.browserId).toBe("browser-1");
  });

  it("is not used after a no, even if PostHog's cookie is still there", async () => {
    const context = await contextOf("/overview", await analyticsCookies(false, "browser-1"));
    expect(context).toBeDefined();
    expect(context?.browserId).toBeUndefined();
  });

  it("is not used without the consent cookie", async () => {
    // The browser stops sending the consent cookie when it expires after a year.
    // PostHog's cookie could still be there.
    const onlyPosthogCookie = `ph_jts=${encodeURIComponent('{"distinct_id":"browser-1"}')}`;

    const context = await contextOf("/overview", onlyPosthogCookie);

    expect(context).toBeDefined();
    expect(context?.browserId).toBeUndefined();
  });

  it("is missing without PostHog's cookie", async () => {
    const consentCookie = (await consentCookieHeader(true)).split(";")[0];
    const context = await contextOf("/overview", consentCookie);
    expect(context).toBeDefined();
    expect(context?.browserId).toBeUndefined();
  });

  it.each(["broken", "%", "null", "%7B%7D", "%7B%22distinct_id%22%3A1%7D"])(
    "is missing when PostHog's cookie holds %s",
    async (value) => {
      const consentCookie = (await consentCookieHeader(true)).split(";")[0];
      const context = await contextOf("/overview", `${consentCookie}; ph_jts=${value}`);
      expect(context).toBeDefined();
      expect(context?.browserId).toBeUndefined();
    },
  );

  it("is never taken from the cookie of another application", async () => {
    const cookies = await analyticsCookies(true, "browser-1");
    const context = await contextOf("/overview", cookies.replace("ph_jts=", "ph_other="));
    expect(context).toBeDefined();
    expect(context?.browserId).toBeUndefined();
  });
});

describe("without PostHog", () => {
  it("handles the request without a context", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", undefined);
    const context = await contextOf("/overview", await analyticsCookies(true, "browser-1"));
    expect(context).toBeUndefined();
  });
});

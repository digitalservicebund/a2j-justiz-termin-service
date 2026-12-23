// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BASE_PATH } from "../web/base-path.ts";
import { consentCookieHeader, consentHeaders, getConsent } from "./consent.server.ts";

// The request a browser sends back with the cookie from the header.
async function requestWith(consent: boolean): Promise<Request> {
  const cookie = (await consentCookieHeader(consent)).split(";")[0];
  return new Request("http://localhost:3000/", { headers: { Cookie: cookie } });
}

describe("analytics consent", () => {
  beforeEach(() => {
    vi.stubEnv("BASE_URL", "http://localhost:3000");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is unknown until the person answers", async () => {
    expect(await getConsent(new Request("http://localhost:3000/"))).toBeUndefined();
  });

  it("reads back a yes and a no", async () => {
    expect(await getConsent(await requestWith(true))).toBe(true);
    expect(await getConsent(await requestWith(false))).toBe(false);
  });

  it("is unknown when the cookie holds something else", async () => {
    const request = new Request("http://localhost:3000/", {
      headers: { Cookie: "jts.analytics-consent=broken" },
    });
    expect(await getConsent(request)).toBeUndefined();
  });

  it("keeps the cookie to this app and away from scripts", async () => {
    const header = await consentCookieHeader(true);
    expect(header).toContain("jts.analytics-consent=");
    expect(header).toContain(`Path=${BASE_PATH}`);
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
  });

  it.each([
    ["http://example.com", false],
    ["https://example.com", true],
  ])("sets Secure only when the app is served over HTTPS (%s)", async (baseUrl, secure) => {
    vi.stubEnv("BASE_URL", baseUrl);
    expect((await consentCookieHeader(true)).includes("Secure")).toBe(secure);
  });
});

describe("consent headers", () => {
  beforeEach(() => {
    vi.stubEnv("BASE_URL", "http://localhost:3000");
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phc_test");
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "https://posthog.example.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("deletes PostHog's cookie with a no", async () => {
    const [answer, posthog, ...others] = (await consentHeaders(false)).getSetCookie();

    expect(answer).toBe(await consentCookieHeader(false));
    expect(posthog).toMatch(/^ph_jts=;.*Path=\/;.*Max-Age=0/);
    expect(others).toEqual([]);
  });

  it("only stores the answer with a yes", async () => {
    expect((await consentHeaders(true)).getSetCookie()).toEqual([await consentCookieHeader(true)]);
  });

  it("only stores the answer without PostHog", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", undefined);
    expect((await consentHeaders(false)).getSetCookie()).toEqual([
      await consentCookieHeader(false),
    ]);
  });
});

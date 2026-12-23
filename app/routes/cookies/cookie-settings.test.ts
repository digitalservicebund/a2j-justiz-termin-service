// @vitest-environment node
import { redirect } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { consentCookieHeader } from "~/lib/analytics/consent.server";
import { stopPosthog } from "~/lib/analytics/posthog-browser";
import { track } from "~/lib/analytics/track.server";

import {
  action,
  clientAction,
  CONSENT_MISSING,
  CONSENT_NOT_SAVED,
  loader,
} from "./cookie-settings";

vi.mock("~/lib/analytics/posthog-browser", () => ({ stopPosthog: vi.fn() }));
vi.mock("~/lib/analytics/track.server", () => ({ track: vi.fn() }));

const URL = "http://localhost:3000/cookie-einstellungen";

type LoaderArgs = Parameters<typeof loader>[0];
type ActionArgs = Parameters<typeof action>[0];

function open(search = "", cookie = "") {
  const request = new Request(`${URL}${search}`, { headers: { Cookie: cookie } });
  return callLoader(loader, { request } as LoaderArgs);
}

function answer(fields: Record<string, string>) {
  const request = new Request(URL, { method: "POST", body: new URLSearchParams(fields) });
  return callAction(action, { request } as ActionArgs);
}

// The cookie a browser sends back after the answer was stored.
async function storedCookie(consent: boolean) {
  return (await consentCookieHeader(consent)).split(";")[0];
}

beforeEach(() => {
  vi.stubEnv("BASE_URL", "http://localhost:3000");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("cookie settings loader", () => {
  it("has no answer before the person gave one", async () => {
    expect(await open()).toMatchObject({ data: { consent: undefined, saved: false } });
  });

  it("shows the stored answer", async () => {
    expect(await open("", await storedCookie(false))).toMatchObject({
      data: { consent: false },
    });
  });

  it("says that the answer was saved after saving", async () => {
    expect(await open("?gespeichert")).toMatchObject({ data: { saved: true } });
  });
});

describe("cookie settings action", () => {
  it.each([
    ["true", true],
    ["false", false],
  ])("stores %s and shows the page again", async (value, consent) => {
    const outcome = await answer({ consent: value });

    expect(outcome).toMatchObject({
      status: 302,
      location: "/cookie-einstellungen?gespeichert",
    });
    expect(outcome.headers.get("Set-Cookie")).toContain(
      (await storedCookie(consent)).split("=")[1],
    );
  });

  it("sends the person back to the page where they answered the banner", async () => {
    const outcome = await answer({ consent: "true", returnTo: "/anfrage/token-1?teilnehmer=p1" });

    expect(outcome).toMatchObject({ status: 302, location: "/anfrage/token-1?teilnehmer=p1" });
    expect(outcome.headers.get("Set-Cookie")).toContain((await storedCookie(true)).split("=")[1]);
  });

  it.each(["https://example.com", "//example.com", "/\\example.com", "overview"])(
    "never sends the person to %s, but to the settings",
    async (returnTo) => {
      const outcome = await answer({ consent: "true", returnTo });

      expect(outcome).toMatchObject({
        status: 302,
        location: "/cookie-einstellungen?gespeichert",
      });
    },
  );

  it("answers the banner's fetcher without a redirect when JavaScript runs", async () => {
    const outcome = await answer({ consent: "false", returnTo: "/overview", js: "1" });

    expect(outcome).toMatchObject({ status: 200, location: null, data: { saved: true } });
    expect(outcome.headers.get("Set-Cookie")).toContain((await storedCookie(false)).split("=")[1]);
  });

  it.each<Record<string, string>>([{}, { consent: "maybe" }])(
    "asks for an answer when given %o",
    async (fields) => {
      const outcome = await answer(fields);

      expect(outcome).toMatchObject({ status: 400, data: { error: CONSENT_MISSING } });
      expect(outcome.headers.get("Set-Cookie")).toBeNull();
    },
  );
});

describe("the event for an answer", () => {
  beforeEach(() => {
    vi.mocked(track).mockClear();
  });

  it("says what was answered in the banner", async () => {
    await answer({ consent: "true", returnTo: "/overview" });
    expect(track).toHaveBeenCalledWith(
      "responded to cookie banner",
      { consent: "true", source: "banner" },
      expect.anything(),
    );
  });

  it("says what was answered on the settings page", async () => {
    await answer({ consent: "false" });
    expect(track).toHaveBeenCalledWith(
      "responded to cookie banner",
      { consent: "false", source: "settings" },
      expect.anything(),
    );
  });

  // The request that withdraws the consent still carries the old yes.
  it("uses the shared id for a no", async () => {
    await answer({ consent: "false" });
    expect(track).toHaveBeenCalledWith(expect.anything(), expect.anything(), { useSharedId: true });
  });

  it("may use the id of the browser for a yes", async () => {
    await answer({ consent: "true" });
    expect(track).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      useSharedId: false,
    });
  });

  it("is not sent without an answer", async () => {
    await answer({});
    expect(track).not.toHaveBeenCalled();
  });
});

describe("cookie settings client action", () => {
  type ClientArgs = Parameters<typeof clientAction>[0];

  beforeEach(() => {
    vi.mocked(stopPosthog).mockClear();
  });

  it("passes on what the server answers", async () => {
    const serverAction = vi.fn().mockResolvedValue({ saved: true });
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "true" }),
    });

    const outcome = await callAction(clientAction, {
      request,
      serverAction,
    } as unknown as ClientArgs);

    expect(outcome).toMatchObject({ data: { saved: true } });
  });

  it("follows the redirect after saving", async () => {
    const serverAction = vi.fn().mockRejectedValue(redirect("/cookie-einstellungen?gespeichert"));
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "true" }),
    });

    const outcome = await callAction(clientAction, {
      request,
      serverAction,
    } as unknown as ClientArgs);

    expect(outcome).toMatchObject({ status: 302, location: "/cookie-einstellungen?gespeichert" });
  });

  it("answers a failed request with a message instead of the error page", async () => {
    const serverAction = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "true" }),
    });

    const outcome = await callAction(clientAction, {
      request,
      serverAction,
    } as unknown as ClientArgs);

    expect(outcome).toMatchObject({
      thrown: false,
      status: 503,
      data: { error: CONSENT_NOT_SAVED },
    });
  });

  it("stops PostHog at once when a no from the banner is saved", async () => {
    const serverAction = vi.fn().mockResolvedValue({ saved: true });
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "false" }),
    });

    await callAction(clientAction, { request, serverAction } as unknown as ClientArgs);

    expect(stopPosthog).toHaveBeenCalledOnce();
  });

  it("stops PostHog at once when a no from the settings page is saved", async () => {
    const serverAction = vi.fn().mockRejectedValue(redirect("/cookie-einstellungen?gespeichert"));
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "false" }),
    });

    await callAction(clientAction, { request, serverAction } as unknown as ClientArgs);

    expect(stopPosthog).toHaveBeenCalledOnce();
  });

  it("does not stop PostHog after a yes", async () => {
    const serverAction = vi.fn().mockRejectedValue(redirect("/cookie-einstellungen?gespeichert"));
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "true" }),
    });

    await callAction(clientAction, { request, serverAction } as unknown as ClientArgs);

    expect(stopPosthog).not.toHaveBeenCalled();
  });

  it("does not stop PostHog when the no was not saved", async () => {
    const serverAction = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const request = new Request(URL, {
      method: "POST",
      body: new URLSearchParams({ consent: "false" }),
    });

    await callAction(clientAction, { request, serverAction } as unknown as ClientArgs);

    expect(stopPosthog).not.toHaveBeenCalled();
  });
});

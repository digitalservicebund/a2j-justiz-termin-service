// @vitest-environment node
import { redirect } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { consentCookieHeader } from "~/lib/analytics/consent.server";

import {
  action,
  clientAction,
  CONSENT_MISSING,
  CONSENT_NOT_SAVED,
  loader,
} from "./cookie-settings";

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

describe("cookie settings client action", () => {
  type ClientArgs = Parameters<typeof clientAction>[0];
  const send = (serverAction: () => Promise<unknown>) =>
    callAction(clientAction, { serverAction } as ClientArgs);

  it("passes on what the server answers", async () => {
    expect(await send(async () => ({ saved: true }))).toMatchObject({ data: { saved: true } });
  });

  it("follows the redirect after saving", async () => {
    const outcome = await send(async () => {
      throw redirect("/cookie-einstellungen?gespeichert");
    });

    expect(outcome).toMatchObject({ status: 302, location: "/cookie-einstellungen?gespeichert" });
  });

  it("answers a failed request with a message instead of the error page", async () => {
    const outcome = await send(async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(outcome).toMatchObject({
      thrown: false,
      status: 503,
      data: { error: CONSENT_NOT_SAVED },
    });
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { consentCookieHeader } from "~/lib/analytics/consent.server";

import { action, CONSENT_MISSING, loader } from "./cookie-settings";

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

  it.each<Record<string, string>>([{}, { consent: "maybe" }])(
    "asks for an answer when given %o",
    async (fields) => {
      const outcome = await answer(fields);

      expect(outcome).toMatchObject({ status: 400, data: { error: CONSENT_MISSING } });
      expect(outcome.headers.get("Set-Cookie")).toBeNull();
    },
  );
});

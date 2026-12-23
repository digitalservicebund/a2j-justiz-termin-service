import { gunzipSync } from "node:zlib";

import posthog from "posthog-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { BASE_PATH } from "../web/base-path.ts";

// The SDK keeps the fetch() it finds when it is imported, so the fake has to be there before.
const network = vi.hoisted(() => {
  const network = { send: async (_url: unknown, _init?: RequestInit) => new Response("{}") };
  globalThis.fetch = (url, init) => network.send(url, init);
  return network;
});

const CONFIG = { apiKey: "phc_test", apiHost: "https://ph.example.com" };

// A browser tab that has not loaded PostHog yet. All tabs share the cookies and the local storage.
// The SDK is the same object in each, so only one tab of a test can run it.
async function openTab() {
  vi.resetModules();
  return import("./posthog-browser.ts");
}

// The SDK collects events and sends them every three seconds.
const requestsAreSent = () => new Promise((resolve) => setTimeout(resolve, 3_500));

beforeEach(() => {
  localStorage.clear();
  document.cookie = "ph_jts=; Path=/; Max-Age=0";
  history.replaceState(null, "", `${BASE_PATH}/overview`);
  network.send = async () => Response.json({ featureFlags: {}, surveys: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// What a request says in plain text. The SDK compresses events, and encodes flag requests as base64.
async function readable(url: unknown, body: RequestInit["body"]): Promise<string> {
  const bytes = body ? Buffer.from(await new Response(body).arrayBuffer()) : Buffer.alloc(0);
  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = (gzipped ? gunzipSync(bytes) : bytes).toString();
  const encoded = String(url).includes("compression=base64")
    ? new URLSearchParams(text).get("data")
    : null;
  return `${String(url)} ${encoded ? Buffer.from(encoded, "base64").toString() : text}`;
}

// Runs the real SDK. An SDK update that adds a property with a raw URL has to fail here.
// The visit takes a few seconds, so it happens once and each test checks one thing about it.
describe("a visit to a page with a token in its URL", () => {
  let sent = "";
  let cookies = "";
  let scripts = 0;

  beforeAll(async () => {
    network.send = async (url, init) => {
      sent += `${await readable(url, init?.body)}\n`;
      // The PostHog project allows autocapture and has the session recording on.
      return Response.json({
        featureFlags: {},
        autocapture_opt_out: false,
        sessionRecording: { endpoint: "/s/" },
        surveys: [],
      });
    };
    const page = `${BASE_PATH}/anfrage/secret-token`;
    vi.spyOn(document, "referrer", "get").mockReturnValue(`${location.origin}${page}`);
    history.replaceState(null, "", `${page}?teilnehmer=secret-token`);
    document.body.innerHTML = `<a href="${page}">Person A</a>
      <button id="secret-token" aria-label="Person A">Person A</button>`;

    const { startPosthog } = await openTab();
    await startPosthog(CONFIG);
    history.pushState(null, "", `${BASE_PATH}/unknown-page`);
    history.pushState(null, "", `${page}/zusammenfassung?teilnehmer=secret-token`);
    // The SDK ignores clicks until its remote configuration has arrived, so click until one is sent.
    await vi.waitUntil(
      () => {
        document.querySelector("button")?.click();
        document.querySelector("a")?.click();
        return sent.includes("$autocapture") && sent.includes("/flags/");
      },
      { timeout: 8_000, interval: 500 },
    );
    cookies = decodeURIComponent(document.cookie);
    scripts = document.querySelectorAll("script").length;
  }, 10_000);

  it("sends page views with the token replaced by its name", () => {
    expect(sent).toContain(`"$pathname":"${BASE_PATH}/anfrage/:token/zusammenfassung"`);
  });

  it("never sends the token", () => {
    expect(sent).not.toContain("secret-token");
  });

  it("never sends texts of the page", () => {
    expect(sent).not.toContain("Person A");
  });

  it("sends nothing about a page that no route matches", () => {
    expect(sent).not.toContain("unknown-page");
    // Scrubbing alone would still send the event, with an empty path.
    expect(sent).not.toContain('"$pathname":""');
  });

  it("does not record the session, even if the project has it on", () => {
    expect(sent).toContain('"$recording_status":"disabled"');
    expect(sent).not.toMatch(/"\$recording_status":"(?!disabled")/);
  });

  it("loads no further scripts from PostHog", () => {
    expect(scripts).toBe(0);
  });

  it("marks the events as coming from this application", () => {
    expect(sent).toContain('"app":"jts"');
  });

  it("uses its own cookie, not the default one that other applications share", () => {
    expect(cookies).toContain("ph_jts=");
    expect(cookies).not.toContain("ph_phc_test");
  });

  it("keeps the token out of the cookie", () => {
    expect(cookies).not.toContain("secret-token");
  });
});

describe("withdrawing consent", () => {
  it("deletes the cookie and the local storage", async () => {
    const { startPosthog, stopPosthog } = await openTab();
    await startPosthog(CONFIG);
    expect(document.cookie).toContain("ph_jts=");
    expect(localStorage.getItem("ph_jts")).not.toBeNull();

    stopPosthog();

    expect(document.cookie).not.toContain("ph_jts=");
    expect(localStorage.getItem("ph_jts")).toBeNull();
  });

  it("stops the other open tabs", async () => {
    await (await openTab()).startPosthog(CONFIG);
    expect(posthog.capture("before")).toBeDefined();

    // This tab still shows the banner and never loaded PostHog.
    (await openTab()).stopPosthog();

    expect(posthog.capture("after")).toBeUndefined();
    history.pushState(null, "", `${BASE_PATH}/kalender`);
    expect(document.cookie).not.toContain("ph_jts=");
    expect(localStorage.getItem("ph_jts")).toBeNull();
  });

  it("gives the person a new id when they agree again, but not on every page", async () => {
    const { startPosthog, stopPosthog } = await openTab();
    await startPosthog(CONFIG);
    const id = posthog.get_distinct_id();
    await (await openTab()).startPosthog(CONFIG);
    expect(posthog.get_distinct_id()).toBe(id);

    stopPosthog();
    await startPosthog(CONFIG);

    expect(posthog.capture("agreed again")).toBeDefined();
    expect(posthog.get_distinct_id()).not.toBe(id);
    expect(document.cookie).toContain("ph_jts=");
    expect(document.cookie).not.toContain(id);
  });

  it("does not contact PostHog again", async () => {
    const request = vi.fn(async () => Response.json({}));
    network.send = request;
    const { startPosthog, stopPosthog } = await openTab();
    await startPosthog(CONFIG);
    await requestsAreSent();
    expect(request).toHaveBeenCalled();
    request.mockClear();

    stopPosthog();
    posthog.capture("after");
    history.pushState(null, "", `${BASE_PATH}/cookie-einstellungen`);
    await requestsAreSent();

    expect(request).not.toHaveBeenCalled();
  }, 10_000);

  it("does not start PostHog if it was still loading", async () => {
    const init = vi.spyOn(posthog, "init");
    const { startPosthog, stopPosthog } = await openTab();

    const starting = startPosthog(CONFIG);
    stopPosthog();
    await starting;

    expect(init).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain("ph_jts=");
  });

  it("deletes the cookie that is left when the consent has expired", async () => {
    document.cookie = "ph_jts=left-over; Path=/";
    (await openTab()).stopPosthog();
    expect(document.cookie).not.toContain("ph_jts=");
  });

  it("stops even if the browser blocks the local storage", async () => {
    const { startPosthog, stopPosthog } = await openTab();
    await startPosthog(CONFIG);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    stopPosthog();

    expect(posthog.capture("after")).toBeUndefined();
  });
});

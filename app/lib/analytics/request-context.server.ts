import { AsyncLocalStorage } from "node:async_hooks";

import { BASE_PATH } from "../web/base-path.ts";
import { getPosthogConfig, POSTHOG_COOKIE } from "./config.ts";
import { getConsent } from "./consent.server.ts";

// What the server events of a request need to know about it. Many events are recorded deep in the
// code, for example in the adapters, which do not get the request.
type AnalyticsContext = {
  // The random id that the browser SDK gave this person. Only set with consent.
  browserId: string | undefined;
  // The route pattern of the page, never its real URL: "/verhandlungstermin-finder/anfrage/:token".
  page: string;
};

const storage = new AsyncLocalStorage<AnalyticsContext>();

// Undefined outside a request, such as in the daily job, and when PostHog is off.
export function getAnalyticsContext(): AnalyticsContext | undefined {
  return storage.getStore();
}

type MiddlewareArgs = { request: Request; pattern: string };

// The middleware of the root route, so it runs for every page, action and resource route. All code
// that runs inside next() can read the context, also work that goes on in the background.
export async function analyticsMiddleware(
  { request, pattern }: MiddlewareArgs,
  next: () => Promise<Response>,
): Promise<Response> {
  if (!getPosthogConfig()) {
    return next();
  }

  const context = {
    browserId: await readBrowserId(request),
    page: pageOf(pattern),
  };
  return storage.run(context, next);
}

// React Router gives the pattern without a slash in front, except for the start page.
//
//   "anfrage/:token" → "/verhandlungstermin-finder/anfrage/:token"
//   "/"              → "/verhandlungstermin-finder/"
function pageOf(pattern: string): string {
  const path = pattern.startsWith("/") ? pattern : `/${pattern}`;
  return `${BASE_PATH}${path}`;
}

// The cookie can outlive the consent, so the consent is checked first. A missing or broken cookie
// means that there is no id.
async function readBrowserId(request: Request): Promise<string | undefined> {
  try {
    const consent = await getConsent(request);
    if (!consent) {
      return undefined;
    }

    const cookie = readCookie(request, POSTHOG_COOKIE);
    if (!cookie) {
      return undefined;
    }

    const { distinct_id: id } = JSON.parse(cookie) as { distinct_id?: unknown };
    if (typeof id !== "string" || id === "") {
      return undefined;
    }
    return id;
  } catch {
    return undefined;
  }
}

// createCookie() from React Router only reads cookies in its own format (base64). The PostHog SDK
// writes URL-encoded JSON:
//
//   "a=1; ph_jts=%7B%22distinct_id%22%3A%22abc%22%7D" → '{"distinct_id":"abc"}'
function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("Cookie") ?? "";
  const prefix = `${name}=`;

  const pair = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!pair) {
    return undefined;
  }

  const value = pair.slice(prefix.length);
  return decodeURIComponent(value);
}

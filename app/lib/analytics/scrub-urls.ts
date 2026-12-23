import { matchRoutes } from "react-router";

import { BASE_PATH } from "../web/base-path.ts";
import { ROUTE_RULES } from "./route-rules.ts";

// Removes tokens and ids from everything that is sent to PostHog. In the examples, "/…" stands for
// the base path.
// - scrubPath: one path
// - scrubText: every URL of this app inside a text
// - scrubDeep: every text inside an event

const ROUTES = Object.keys(ROUTE_RULES).map((path) => ({ path }));

// A URL of this app inside a text: the base path and everything up to a space, quote or bracket.
const APP_URL = new RegExp(`${BASE_PATH}[^\\s"'<>]*`, "gi");

// Replaces each parameter of a path by its name, unless its rule is "keep".
//
//   "/…/anfrage/abc"             → "/…/anfrage/:token"
//   "/…/admin/users/neu/richter" → "/…/admin/users/neu/richter", because its rule is "keep"
//   "/…/unknown-page"            → undefined, because no route matches
export function scrubPath(pathname: string): string | undefined {
  // React Router finds the route, so it is the same one that the app shows.
  const matches = matchRoutes(ROUTES, pathname, BASE_PATH);
  if (!matches) {
    return undefined;
  }

  const { route, params } = matches[0];
  const rule = ROUTE_RULES[route.path];

  const segments = route.path.split("/").map((segment) => {
    const isParameter = segment.startsWith(":");
    if (!isParameter) {
      return segment;
    }

    const name = segment.slice(1);
    if (rule[name] === "keep") {
      return params[name];
    }
    return segment;
  });

  return `${BASE_PATH}/${segments.join("/")}`;
}

// Scrubs the path of every URL and drops its query and hash. A path that no route matches is
// removed, which leaves only what is in front of it, such as the domain.
//
//   "https://example.com/…/anfrage/abc?x=1" → "https://example.com/…/anfrage/:token"
//   "https://example.com/…/unknown-page"    → "https://example.com"
//   "Link: /…/anfrage/abc"                  → "Link: /…/anfrage/:token"
export function scrubText(text: string): string {
  return text.replace(APP_URL, (url) => {
    const pathname = url.replace(/[?#].*$/, "");
    return scrubPath(pathname) ?? "";
  });
}

// Goes through objects and lists, and scrubs every text in them. Keys can contain URLs too.
//
//   { url: "/…/anfrage/abc", clicks: 2 } → { url: "/…/anfrage/:token", clicks: 2 }
//   ["/…/anfrage/abc"]                   → ["/…/anfrage/:token"]
export function scrubDeep<T>(value: T): T {
  if (typeof value === "string") {
    return scrubText(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => scrubDeep(item)) as T;
  }

  const isObject = value !== null && typeof value === "object";
  if (isObject && !(value instanceof Date)) {
    const entries = Object.entries(value).map(([key, item]) => [scrubText(key), scrubDeep(item)]);
    return Object.fromEntries(entries) as T;
  }

  return value;
}

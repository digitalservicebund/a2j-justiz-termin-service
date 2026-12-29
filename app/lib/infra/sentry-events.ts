import type { BrowserOptions, Breadcrumb, ErrorEvent } from "@sentry/react-router";

import { scrubText } from "../analytics/scrub-urls.ts";
import { scrubEmails } from "./redact.ts";

// What is sent to Sentry, in the server, the daily job and the browser (ADR 18). The rules are
// those of our logs: no e-mail addresses, names, tokens, cookies, request bodies or IP addresses.
// URLs carry tokens, so they are scrubbed with the route rules that PostHog uses as well.

// The name of the meta tag in which root.tsx hands the configuration to entry.client. It lives
// here, not in sentry.client.ts: React Router empties *.client modules in the server build, where
// root.tsx renders the tag, so an import from there is undefined on the server.
export const SENTRY_META_NAME = "jts-sentry";

// What the browser needs to start Sentry. The DSN is public by design: it can only send events.
export type SentryConfig = {
  dsn: string;
  environment: string;
  release: string | undefined;
};

// Nothing that Sentry would collect on its own about the person, the request or the data.
export const DATA_COLLECTION: NonNullable<BrowserOptions["dataCollection"]> = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  stackFrameVariables: false,
  databaseQueryData: false,
  queues: false,
};

const scrub = (text: string) => scrubEmails(scrubText(text));

// Only the scrubbed URL of the request, and texts that can quote a URL or an address scrubbed.
// Stack frames stay as they are: their file names are the app's assets, which source maps need.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, request, ...rest } = event;
  return {
    ...rest,
    ...(request?.url ? { request: { url: scrub(request.url) } } : {}),
    ...(event.message ? { message: scrub(event.message) } : {}),
    ...(event.transaction ? { transaction: scrub(event.transaction) } : {}),
    ...(event.exception?.values
      ? {
          exception: {
            ...event.exception,
            values: event.exception.values.map((value) =>
              value.value ? { ...value, value: scrub(value.value) } : value,
            ),
          },
        }
      : {}),
    ...(event.extra ? { extra: scrubValues(event.extra) } : {}),
  };
}

// Console lines are left out: libraries print what they like there. URLs of navigations and
// requests, and their messages, are scrubbed.
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === "console") return null;
  return {
    ...breadcrumb,
    ...(breadcrumb.message ? { message: scrub(breadcrumb.message) } : {}),
    ...(breadcrumb.data ? { data: scrubValues(breadcrumb.data) } : {}),
  };
}

function scrubValues(values: Record<string, unknown>): Record<string, unknown> {
  return scrubValue(values) as Record<string, unknown>;
}

function scrubValue(value: unknown): unknown {
  if (typeof value === "string") return scrub(value);
  if (Array.isArray(value)) return value.map((item) => scrubValue(item));
  if (value !== null && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrubValue(item)]));
  }
  return value;
}

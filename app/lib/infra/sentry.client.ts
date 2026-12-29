import * as Sentry from "@sentry/react-router";

import {
  DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
  SENTRY_META_NAME,
  type SentryConfig,
} from "./sentry-events.ts";

// Sentry in the browser (ADR 18), for everyone and without consent, like the other A2J services.
// Nothing that identifies the person is sent, and URLs are scrubbed (sentry-events.ts).

// Never import from this module in code that also runs on the server: React Router empties *.client
// modules there. Shared values live in sentry-events.ts.

// The configuration from the meta tag that root.tsx writes. It is read before the page hydrates, so
// errors while hydrating are caught too.
export function readSentryConfig(doc: Document = document): SentryConfig | null {
  const content = doc.querySelector(`meta[name="${SENTRY_META_NAME}"]`)?.getAttribute("content");
  if (!content) return null;
  try {
    return JSON.parse(content) as SentryConfig;
  } catch {
    return null;
  }
}

export function startSentryInBrowser(config = readSentryConfig()): void {
  if (!config) return;
  Sentry.init({
    ...config,
    dataCollection: DATA_COLLECTION,
    // No tracing and no session replay (ADR 18).
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
}

// For HydratedRouter: errors in loaders, actions and while rendering in the browser.
export const sentryOnError = Sentry.sentryOnError;

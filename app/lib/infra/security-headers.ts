import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import helmet from "helmet";

import { BASE_PATH } from "../web/base-path.ts";

// Where browsers send reports of the Content Security Policy (csp-report.ts). The infra repo
// exempts this path from basic auth, because browsers send reports without the password.
export const CSP_REPORT_PATH = `${BASE_PATH}/csp-report`;
// The name `report-to` refers to, defined in the Reporting-Endpoints header.
const REPORT_GROUP = "csp";

type Response = ServerResponse & { locals: { cspNonce?: string } };

const nonceSource = (_req: IncomingMessage, res: ServerResponse) =>
  `'nonce-${(res as Response).locals.cspNonce}'`;

// A new value for every response, so a script injected into a page cannot guess it.
export function createNonce(): string {
  return randomBytes(16).toString("base64");
}

export type SecurityHeaderOptions = {
  // The address PostHog sends events to, when PostHog is configured (getPosthogConfig()).
  posthogHost?: string;
  // The DSN of Sentry, when Sentry is configured (getSentryConfig()). Browsers send errors to its origin.
  sentryDsn?: string;
  // Without the CSP: Vite's development server injects scripts without a nonce.
  contentSecurityPolicy?: boolean;
};

// The security headers of every response: pages, assets, health checks and the API (ADR 17). Puts
// the nonce of the CSP into res.locals.cspNonce, which React Router gets through the load context
// (app/app.ts) and writes on every script it renders.
export function securityHeaders({
  posthogHost,
  sentryDsn,
  contentSecurityPolicy = true,
}: SecurityHeaderOptions = {}) {
  const connectOrigins = [posthogHost, sentryDsn].flatMap((url) =>
    url ? [new URL(url).origin] : [],
  );
  const headers = helmet({
    contentSecurityPolicy: contentSecurityPolicy && {
      useDefaults: false,
      directives: {
        "default-src": ["'self'"],
        // Only scripts with the nonce, and what they load ('strict-dynamic'): React Router's
        // inline scripts and module preloads, the Temporal polyfill, the route modules.
        "script-src": [nonceSource, "'strict-dynamic'"],
        // react-select writes its styles into <style> elements, with the nonce
        // (app/components/shared/autoSuggest/useStyleCache.ts).
        "style-src": ["'self'", nonceSource],
        // KERN draws its icons with data: URLs in its CSS.
        "img-src": ["'self'", "data:"],
        "font-src": ["'self'"],
        "connect-src": ["'self'", ...connectOrigins],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        "object-src": ["'none'"],
        "base-uri": ["'none'"],
        "report-uri": [CSP_REPORT_PATH],
        "report-to": [REPORT_GROUP],
      },
    },
    strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true, preload: false },
    // Not no-referrer: with it, browsers send `Origin: null` on form posts, and React Router's
    // CSRF check rejects them. same-origin sends nothing to other sites either.
    referrerPolicy: { policy: "same-origin" },
    xFrameOptions: { action: "deny" },
    crossOriginOpenerPolicy: { policy: "same-origin" },
    crossOriginResourcePolicy: { policy: "same-origin" },
    crossOriginEmbedderPolicy: false,
  });

  return (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    const response = res as Response;
    response.locals ??= {};
    response.locals.cspNonce = createNonce();
    if (contentSecurityPolicy) {
      res.setHeader("Reporting-Endpoints", `${REPORT_GROUP}="${CSP_REPORT_PATH}"`);
    }
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    headers(req, res, next);
  };
}

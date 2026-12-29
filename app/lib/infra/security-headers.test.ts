// @vitest-environment node
import type { AddressInfo } from "node:net";

import express from "express";
import { afterEach, describe, expect, it } from "vitest";

import {
  CSP_REPORT_PATH,
  securityHeaders,
  type SecurityHeaderOptions,
} from "./security-headers.ts";

let close: (() => void) | undefined;
afterEach(() => close?.());

// The headers of a response from an Express app with the security headers, and the nonce the app
// saw in res.locals.
async function responseWith(options?: SecurityHeaderOptions) {
  const app = express();
  app.use(securityHeaders(options));
  app.get("/", (_req, res) => {
    res.send(res.locals.cspNonce);
  });
  const server = app.listen(0);
  close = () => server.close();
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/`);
  return { headers: response.headers, nonce: await response.text() };
}

const directives = (csp: string | null) =>
  new Map(
    (csp ?? "").split(";").map((part) => {
      const [name = "", ...values] = part.trim().split(" ");
      return [name, values];
    }),
  );

describe("securityHeaders", () => {
  it("sets the headers agreed in ADR 17", async () => {
    const { headers } = await responseWith();
    expect(headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("x-frame-options")).toBe("DENY");
    // Not no-referrer, which makes browsers send `Origin: null` on form posts.
    expect(headers.get("referrer-policy")).toBe("same-origin");
    expect(headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(headers.get("cross-origin-embedder-policy")).toBeNull();
    expect(headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=(), payment=()",
    );
    expect(headers.get("reporting-endpoints")).toBe(`csp="${CSP_REPORT_PATH}"`);
  });

  it("allows only scripts with this response's nonce, and reports violations", async () => {
    const { headers, nonce } = await responseWith();
    const csp = directives(headers.get("content-security-policy"));
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(csp.get("script-src")).toEqual([`'nonce-${nonce}'`, "'strict-dynamic'"]);
    expect(csp.get("style-src")).toEqual(["'self'", `'nonce-${nonce}'`]);
    expect(csp.get("default-src")).toEqual(["'self'"]);
    expect(csp.get("img-src")).toEqual(["'self'", "data:"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'none'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
    expect(csp.get("report-uri")).toEqual([CSP_REPORT_PATH]);
    expect(csp.get("report-to")).toEqual(["csp"]);
    // Would turn the plain http of local runs and E2E tests into https.
    expect(csp.has("upgrade-insecure-requests")).toBe(false);
  });

  it("gives every response a new nonce", async () => {
    const first = await responseWith();
    const second = await responseWith();
    expect(first.nonce).not.toBe(second.nonce);
  });

  it("lets the browser reach PostHog only when it is configured", async () => {
    const without = await responseWith();
    expect(directives(without.headers.get("content-security-policy")).get("connect-src")).toEqual([
      "'self'",
    ]);

    const withPosthog = await responseWith({ posthogHost: "https://ph.example.com/ingest" });
    expect(
      directives(withPosthog.headers.get("content-security-policy")).get("connect-src"),
    ).toEqual(["'self'", "https://ph.example.com"]);
  });

  it("lets the browser reach Sentry's ingest origin when Sentry is configured", async () => {
    const response = await responseWith({
      posthogHost: "https://ph.example.com/ingest",
      sentryDsn: "https://key@o1.ingest.example.com/42",
    });
    expect(directives(response.headers.get("content-security-policy")).get("connect-src")).toEqual([
      "'self'",
      "https://ph.example.com",
      "https://o1.ingest.example.com",
    ]);
  });

  it("leaves out the CSP and its report endpoint when asked to, for Vite in development", async () => {
    const { headers, nonce } = await responseWith({ contentSecurityPolicy: false });
    expect(headers.get("content-security-policy")).toBeNull();
    expect(headers.get("reporting-endpoints")).toBeNull();
    expect(headers.get("strict-transport-security")).not.toBeNull();
    expect(nonce).not.toBe("");
  });
});

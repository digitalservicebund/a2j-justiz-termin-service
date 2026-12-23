import express, { type NextFunction, type Request, type Response } from "express";
import type { Logger } from "pino";

import { scrubPath } from "../analytics/scrub-urls.ts";
import { log } from "./logging.ts";
import { CSP_REPORT_PATH } from "./security-headers.ts";

export const MAX_REPORT_BYTES = 16 * 1024;
// Per pod. More reports in a minute are dropped, so a broken page or someone posting reports
// cannot flood the log.
export const MAX_LOGGED_PER_MINUTE = 100;

// report-uri (Firefox) and report-to (Chrome, Safari).
const REPORT_TYPES = ["application/csp-report", "application/reports+json"];
// What browsers put in place of a URL for code that is not loaded from one.
const KEYWORDS = new Set([
  "inline",
  "eval",
  "wasm-eval",
  "trusted-types-policy",
  "trusted-types-sink",
]);
const MAX_PATH_LENGTH = 200;

export type CspViolation = {
  directive: string;
  blocked: string;
  route: string;
  disposition: "enforce" | "report";
};

type RawViolation = {
  documentURL?: unknown;
  blockedURL?: unknown;
  directive?: unknown;
  disposition?: unknown;
};

const text = (value: unknown) => (typeof value === "string" ? value : "");

// The reports in a body of either format, as they came.
function rawViolations(body: unknown): RawViolation[] {
  if (Array.isArray(body)) {
    return body
      .filter((report) => report?.type === "csp-violation" && report.body)
      .map(({ body: report }) => ({
        documentURL: report.documentURL,
        blockedURL: report.blockedURL,
        directive: report.effectiveDirective,
        disposition: report.disposition,
      }));
  }
  const report = (body as { "csp-report"?: Record<string, unknown> } | undefined)?.["csp-report"];
  if (!report) return [];
  return [
    {
      documentURL: report["document-uri"],
      blockedURL: report["blocked-uri"],
      directive: report["effective-directive"] ?? text(report["violated-directive"]).split(" ")[0],
      disposition: report.disposition,
    },
  ];
}

function urlOrUndefined(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

// What was blocked, without anything that can identify a person: origin and path for another
// site, never the query; `self` for the app itself, whose paths can hold tokens; the keyword for
// inline code.
export function describeBlocked(blockedURL: string, documentURL: string): string {
  if (KEYWORDS.has(blockedURL)) return blockedURL;
  const blocked = urlOrUndefined(blockedURL);
  if (!blocked) return "unknown";
  if (blocked.protocol !== "https:" && blocked.protocol !== "http:") {
    return blocked.protocol.slice(0, -1); // data, blob, …
  }
  if (blocked.origin === urlOrUndefined(documentURL)?.origin) return "self";
  return `${blocked.origin}${blocked.pathname}`.slice(0, MAX_PATH_LENGTH);
}

// The reports of a request body, reduced to what may go into the log (ADR 17).
export function cspViolations(body: unknown): CspViolation[] {
  return rawViolations(body).map((raw) => {
    const documentURL = text(raw.documentURL);
    const directive = text(raw.directive);
    const pathname = urlOrUndefined(documentURL)?.pathname;
    return {
      directive: /^[a-z-]{1,40}$/.test(directive) ? directive : "unknown",
      blocked: describeBlocked(text(raw.blockedURL), documentURL),
      route: (pathname && scrubPath(pathname)) || "unknown",
      disposition: raw.disposition === "report" ? "report" : "enforce",
    };
  });
}

// POST CSP_REPORT_PATH: logs each violation as a warning and answers 204, also to a body it cannot
// read. A plain Express route, because React Router's CSRF check rejects the `Origin: null`
// browsers may send with reports.
export function cspReportHandler({
  logger = log,
  now = Date.now,
}: { logger?: Logger; now?: () => number } = {}) {
  let windowStart = now();
  let logged = 0;
  const mayLog = () => {
    if (now() - windowStart >= 60_000) {
      windowStart = now();
      logged = 0;
    }
    logged += 1;
    return logged <= MAX_LOGGED_PER_MINUTE;
  };

  const router = express.Router();
  router.post(
    CSP_REPORT_PATH,
    express.json({ type: REPORT_TYPES, limit: MAX_REPORT_BYTES }),
    (req: Request, res: Response) => {
      for (const violation of cspViolations(req.body)) {
        if (!mayLog()) break;
        logger.warn(violation, "CSP violation");
      }
      res.status(204).end();
    },
    // A body that is too large or not JSON: nothing to log, and nothing the browser could fix.
    (_error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      res.status(204).end();
    },
  );
  return router;
}

// @vitest-environment node
import type { AddressInfo } from "node:net";

import express from "express";
import type { Logger } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cspReportHandler,
  cspViolations,
  describeBlocked,
  MAX_LOGGED_PER_MINUTE,
  MAX_REPORT_BYTES,
} from "./csp-report.ts";
import { CSP_REPORT_PATH } from "./security-headers.ts";

const PAGE = "https://jts.example.com/verhandlungstermin-finder/anfrage/secret-token?x=1";

describe("describeBlocked", () => {
  it("names another site with origin and path, without the query", () => {
    expect(describeBlocked("https://ph.example.com/static/surveys.js?token=abc#x", PAGE)).toBe(
      "https://ph.example.com/static/surveys.js",
    );
  });

  it("names the app itself only as self, because its paths can hold tokens", () => {
    expect(
      describeBlocked("https://jts.example.com/verhandlungstermin-finder/anfrage/secret", PAGE),
    ).toBe("self");
  });

  it("keeps the keywords for inline code, and the scheme of data and blob URLs", () => {
    expect(describeBlocked("inline", PAGE)).toBe("inline");
    expect(describeBlocked("eval", PAGE)).toBe("eval");
    expect(describeBlocked("data:image/png;base64,AAAA", PAGE)).toBe("data");
    expect(describeBlocked("blob:https://jts.example.com/1234", PAGE)).toBe("blob");
  });

  it("says unknown for anything else", () => {
    expect(describeBlocked("", PAGE)).toBe("unknown");
    expect(describeBlocked("Person A <person.a@example.com>", PAGE)).toBe("unknown");
  });
});

describe("cspViolations", () => {
  it("reads a report-uri report (Firefox), with the route pattern instead of the page", () => {
    const report = {
      "csp-report": {
        "document-uri": PAGE,
        "blocked-uri": "https://evil.example.com/x.js?session=1",
        "violated-directive": "script-src-elem 'nonce-abc'",
        disposition: "enforce",
        "script-sample": "alert('Person A')",
        referrer: "https://jts.example.com/verhandlungstermin-finder/anfrage/other-token",
      },
    };
    expect(cspViolations(report)).toEqual([
      {
        directive: "script-src-elem",
        blocked: "https://evil.example.com/x.js",
        route: "/verhandlungstermin-finder/anfrage/:token",
        disposition: "enforce",
      },
    ]);
  });

  it("reads report-to reports (Chrome, Safari) and skips other report types", () => {
    const reports = [
      {
        type: "csp-violation",
        url: PAGE,
        body: {
          documentURL: PAGE,
          blockedURL: "inline",
          effectiveDirective: "script-src-elem",
          disposition: "report",
          sample: "alert('Person A')",
        },
      },
      { type: "deprecation", url: PAGE, body: { id: "x" } },
    ];
    expect(cspViolations(reports)).toEqual([
      {
        directive: "script-src-elem",
        blocked: "inline",
        route: "/verhandlungstermin-finder/anfrage/:token",
        disposition: "report",
      },
    ]);
  });

  it("says unknown for a page no route matches and a directive that is not one", () => {
    expect(
      cspViolations({
        "csp-report": {
          "document-uri": "https://jts.example.com/elsewhere/person.a@example.com",
          "blocked-uri": "inline",
          "effective-directive": "<script>",
        },
      }),
    ).toEqual([
      { directive: "unknown", blocked: "inline", route: "unknown", disposition: "enforce" },
    ]);
  });

  it("finds nothing in a body of another shape", () => {
    expect(cspViolations(undefined)).toEqual([]);
    expect(cspViolations({ something: "else" })).toEqual([]);
    expect(cspViolations([{ type: "csp-violation" }])).toEqual([]);
  });
});

describe("cspReportHandler", () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  function start(now = () => 0) {
    const logger = { warn: vi.fn() };
    const app = express();
    app.use(cspReportHandler({ logger: logger as unknown as Logger, now }));
    const server = app.listen(0);
    close = () => server.close();
    const { port } = server.address() as AddressInfo;
    const post = (body: string, type = "application/csp-report") =>
      fetch(`http://127.0.0.1:${port}${CSP_REPORT_PATH}`, {
        method: "POST",
        headers: { "Content-Type": type },
        body,
      });
    return { logger, post };
  }

  const report = JSON.stringify({
    "csp-report": {
      "document-uri": PAGE,
      "blocked-uri": "inline",
      "effective-directive": "script-src",
    },
  });

  it("logs a warning without the page and answers 204", async () => {
    const { logger, post } = start();
    const response = await post(report);
    expect(response.status).toBe(204);
    expect(logger.warn).toHaveBeenCalledWith(
      {
        directive: "script-src",
        blocked: "inline",
        route: "/verhandlungstermin-finder/anfrage/:token",
        disposition: "enforce",
      },
      "CSP violation",
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("secret-token");
  });

  it("answers 204 and logs nothing for other content types, broken JSON and bodies over the limit", async () => {
    const { logger, post } = start();
    expect((await post(report, "text/plain")).status).toBe(204);
    expect((await post("{not json")).status).toBe(204);
    expect((await post(`"${"x".repeat(MAX_REPORT_BYTES)}"`)).status).toBe(204);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it(`logs at most ${MAX_LOGGED_PER_MINUTE} violations a minute`, async () => {
    let time = 0;
    const { logger, post } = start(() => time);
    // Short reports, so that all of them fit into one body.
    const many = JSON.stringify(
      Array.from({ length: MAX_LOGGED_PER_MINUTE + 5 }, () => ({
        type: "csp-violation",
        body: { blockedURL: "inline", effectiveDirective: "img-src" },
      })),
    );
    await post(many, "application/reports+json");
    expect(logger.warn).toHaveBeenCalledTimes(MAX_LOGGED_PER_MINUTE);

    time = 60_000;
    await post(report);
    expect(logger.warn).toHaveBeenCalledTimes(MAX_LOGGED_PER_MINUTE + 1);
  });
});

import type { ErrorEvent } from "@sentry/react-router";
import { describe, expect, it } from "vitest";

import { BASE_PATH } from "../web/base-path.ts";
import { scrubBreadcrumb, scrubEvent } from "./sentry-events.ts";

const host = "https://jts.example.com";
const tokenUrl = `${host}${BASE_PATH}/anfrage/secret-token/zeitfenster?teilnehmer=secret`;
const scrubbedUrl = `${host}${BASE_PATH}/anfrage/:token/zeitfenster`;

describe("scrubEvent", () => {
  it("sends only the scrubbed URL of the request, without the user, headers or cookies", () => {
    const event: ErrorEvent = {
      type: undefined,
      user: { id: "u1", ip_address: "192.0.2.1", email: "person.a@example.com" },
      request: {
        url: tokenUrl,
        headers: { Referer: tokenUrl, "User-Agent": "test" },
        cookies: { session: "secret" },
        query_string: "teilnehmer=secret",
        data: { email: "person.a@example.com" },
      },
    };

    const scrubbed = scrubEvent(event);

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.request).toEqual({ url: scrubbedUrl });
    expect(JSON.stringify(scrubbed)).not.toMatch(/secret|person\.a/);
  });

  it("removes tokens and e-mail addresses from messages, exceptions and extras", () => {
    const event: ErrorEvent = {
      type: undefined,
      message: `Could not load ${tokenUrl}`,
      exception: {
        values: [{ type: "Error", value: "Recipient person.a@example.com rejected" }],
      },
      extra: { logMessage: "send failed", nested: { link: tokenUrl }, attempts: 2 },
    };

    const scrubbed = scrubEvent(event);

    expect(scrubbed.message).toBe(`Could not load ${scrubbedUrl}`);
    expect(scrubbed.exception?.values?.[0]?.value).toBe("Recipient [email] rejected");
    expect(scrubbed.extra).toEqual({
      logMessage: "send failed",
      nested: { link: scrubbedUrl },
      attempts: 2,
    });
  });

  it("keeps the file names of stack frames, which the source maps need", () => {
    const filename = `${host}${BASE_PATH}/assets/root-abc123.js`;
    const event: ErrorEvent = {
      type: undefined,
      exception: { values: [{ type: "TypeError", stacktrace: { frames: [{ filename }] } }] },
    };

    expect(scrubEvent(event).exception?.values?.[0]?.stacktrace?.frames?.[0]?.filename).toBe(
      filename,
    );
  });
});

describe("scrubBreadcrumb", () => {
  it("leaves out console lines", () => {
    expect(scrubBreadcrumb({ category: "console", message: "anything" })).toBeNull();
  });

  it("scrubs the URLs of navigations and requests", () => {
    const breadcrumb = scrubBreadcrumb({
      category: "navigation",
      data: { from: tokenUrl, to: `${BASE_PATH}/umfrage/secret-token` },
    });

    expect(JSON.stringify(breadcrumb)).not.toContain("secret");
    expect(breadcrumb?.data?.from).toBe(scrubbedUrl);
  });
});

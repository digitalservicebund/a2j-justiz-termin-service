import * as Sentry from "@sentry/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SENTRY_META_NAME } from "./sentry-events.ts";
import { readSentryConfig, startSentryInBrowser } from "./sentry.client.ts";

vi.mock("@sentry/react-router", () => ({ init: vi.fn(), sentryOnError: vi.fn() }));

const config = {
  dsn: "https://key@o1.ingest.example.com/42",
  environment: "staging",
  release: "abc",
};

function documentWith(content?: string): Document {
  const doc = document.implementation.createHTMLDocument();
  if (content !== undefined) {
    const meta = doc.createElement("meta");
    meta.name = SENTRY_META_NAME;
    meta.content = content;
    doc.head.append(meta);
  }
  return doc;
}

afterEach(() => vi.clearAllMocks());

describe("readSentryConfig", () => {
  it("reads the configuration that root.tsx writes into the page", () => {
    expect(readSentryConfig(documentWith(JSON.stringify(config)))).toEqual(config);
  });

  it("is null without the meta tag, or with content it cannot read", () => {
    expect(readSentryConfig(documentWith())).toBeNull();
    expect(readSentryConfig(documentWith("{not json"))).toBeNull();
  });
});

describe("startSentryInBrowser", () => {
  it("starts nothing without a configuration", () => {
    startSentryInBrowser(null);

    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("starts Sentry without collecting data about the person", () => {
    startSentryInBrowser(config);

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: config.dsn,
        environment: "staging",
        release: "abc",
        dataCollection: expect.objectContaining({ userInfo: false, cookies: false }),
      }),
    );
  });
});

describe("*.client modules", () => {
  // React Router empties *.client modules in the server build, so a value imported from one is
  // undefined while the server renders. That hid the Sentry meta tag's name once.
  it("are only imported by the client entry and tests", async () => {
    const { readdir, readFile } = await import("node:fs/promises");
    const files = (await readdir("app", { recursive: true })).filter(
      (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && file !== "entry.client.tsx",
    );
    const importers: string[] = [];
    for (const file of files) {
      const source = await readFile(`app/${file}`, "utf8");
      if (/from "[^"]*\.client(\.tsx?)?"/.test(source)) importers.push(file);
    }

    expect(importers).toEqual([]);
  });
});

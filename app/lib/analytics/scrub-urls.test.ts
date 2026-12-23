// @vitest-environment node
import { describe, expect, it } from "vitest";

import { BASE_PATH } from "../web/base-path.ts";
import { scrubDeep, scrubText } from "./scrub-urls.ts";

describe("scrubText", () => {
  it.each([
    ["/", "/"],
    ["/anfrage/secret/zeitfenster?teilnehmer=secret", "/anfrage/:token/zeitfenster"],
    ["/anfrage/secret#secret", "/anfrage/:token"],
    ["/Anfrage/secret", "/anfrage/:token"],
    ["/anfrage/secret.data?_routes=root", "/anfrage/:token"],
    ["/overview/new?entwurf=secret", "/overview/new"],
    ["/overview/secret", "/overview/:appointmentId"],
    ["/admin/users/neu/richter", "/admin/users/neu/richter"],
    ["/admin/users/secret", "/admin/users/:userId"],
    ["/api/auth/magic-link/verify?token=secret", "/api/auth/*"],
    // No route matches.
    ["/anfrage/secret/unknown", undefined],
  ])("cleans %s", (path, expected) => {
    expect(scrubText(`https://example.com${BASE_PATH}${path}`)).toBe(
      `https://example.com${expected === undefined ? "" : BASE_PATH + expected}`,
    );
  });

  it("cleans every URL in a text", () => {
    const url = `${BASE_PATH}/anfrage/secret`;
    expect(scrubText(`a:href="${url}";b:href="${url}?x=secret"`)).toBe(
      `a:href="${BASE_PATH}/anfrage/:token";b:href="${BASE_PATH}/anfrage/:token"`,
    );
  });

  it("leaves other text alone", () => {
    expect(scrubText("https://example.com/anfrage/x?y=1")).toBe(
      "https://example.com/anfrage/x?y=1",
    );
  });
});

describe("scrubDeep", () => {
  it("scrubs nested values and keys, and keeps everything else", () => {
    const url = `${BASE_PATH}/anfrage/secret`;
    const clean = `${BASE_PATH}/anfrage/:token`;
    const timestamp = new Date(0);

    expect(scrubDeep({ [url]: [{ href: url, count: 1, none: null }], timestamp })).toEqual({
      [clean]: [{ href: clean, count: 1, none: null }],
      timestamp,
    });
  });
});

import { describe, expect, it } from "vitest";

import { createdTitle } from "./created-title";

describe("createdTitle", () => {
  it("only confirms the Terminanfrage when no one was invited", () => {
    expect(createdTitle({ email: 0, erv: 0 })).toBe("Sie haben die Terminanfrage erstellt.");
  });

  it("counts the guests invited by e-mail in words, as the design does", () => {
    expect(createdTitle({ email: 3, erv: 0 })).toBe(
      "Sie haben die Terminanfrage erstellt und drei Verfahrensbeteiligte wurden per E-Mail eingeladen.",
    );
  });

  it("counts the guests invited through the ERV", () => {
    expect(createdTitle({ email: 0, erv: 2 })).toBe(
      "Sie haben die Terminanfrage erstellt und zwei Verfahrensbeteiligte wurden über das ERV eingeladen.",
    );
  });

  it("names both channels", () => {
    expect(createdTitle({ email: 3, erv: 1 })).toBe(
      "Sie haben die Terminanfrage erstellt und drei Verfahrensbeteiligte wurden per E-Mail und eine über das ERV eingeladen.",
    );
  });

  it("uses the singular for one person", () => {
    expect(createdTitle({ email: 1, erv: 0 })).toBe(
      "Sie haben die Terminanfrage erstellt und eine verfahrensbeteiligte Person wurde per E-Mail eingeladen.",
    );
  });

  it("writes counts above twelve as digits", () => {
    expect(createdTitle({ email: 13, erv: 0 })).toBe(
      "Sie haben die Terminanfrage erstellt und 13 Verfahrensbeteiligte wurden per E-Mail eingeladen.",
    );
  });
});
